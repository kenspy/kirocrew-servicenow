"""Review domain — read-only app/update-set review tools (sn_update_set, sn_app).

Both are READS on the active instance (check_read → Table API → shaped result),
mirroring the sn_record read pattern. No writes, no provisioner, no audit.

- get_update_set: one update set (local or remote) + its captured sys_update_xml
  updates, each payload redacted-then-capped (reuses the audit sanitize path).
- get_app: one scoped app (sys_app) + a grouped sys_metadata inventory by artifact
  type. Inventory only — full bodies are fetched via sn_record(get).
"""
from __future__ import annotations

import re
from typing import Optional

from ...shared.config import Config
from ...shared.permissions import check_read
from ...shared.servicenow.client import ServiceNowClient
from ..audit.redact import sanitize

_SYS_ID_RE = re.compile(r"^[0-9a-f]{32}$", re.IGNORECASE)

# Per-update payload cap (DQ1): 2x the 8KB audit cap — update XML is legitimately
# larger than an audit entry, but still bounded. redact-then-cap via sanitize().
_UPDATE_PAYLOAD_CAP = 16384

# Default child/artifact page size (DQ2).
_DEFAULT_PAGE = 50

_UPDATE_SET_TABLES = ("sys_update_set", "sys_remote_update_set")


def _looks_like_sys_id(s: str) -> bool:
    return bool(_SYS_ID_RE.match(s.strip()))


class ReviewService:
    def __init__(self, config: Config, client: ServiceNowClient):
        self._config = config
        self._client = client

    def _active(self):
        return self._config.get_active()

    # --- R1: sn_update_set(get) ---------------------------------------------
    def get_update_set(self, identifier: str, *, offset: int = 0,
                       limit: int = _DEFAULT_PAGE) -> dict:
        check_read(self._active())
        header, table = self._resolve_update_set(identifier)
        if header is None:
            return {"not_found": identifier}
        if isinstance(header, list):  # ambiguous
            return {"ambiguous": header}

        set_sysid = header.get("sys_id")
        # Page the captured updates. The client has no offset param; we request
        # limit+1 via the client's truncation detection to compute `more`, and
        # apply offset with sysparm_offset appended to the query.
        query = f"update_set={set_sysid}^ORDERBYsys_created_on"
        rows = self._list_paged("sys_update_xml", query, offset, limit,
                                fields=["sys_id", "name", "type", "target_name",
                                        "payload", "sys_updated_on", "sys_updated_by"])
        updates = [{
            "name": r.get("name"),
            "type": r.get("type"),
            "target_name": r.get("target_name"),
            "sys_id": r.get("sys_id"),
            "updated_on": r.get("sys_updated_on"),
            "updated_by": r.get("sys_updated_by"),
            "payload": sanitize(r.get("payload"),
                                self._config.audit_redact_fields,
                                _UPDATE_PAYLOAD_CAP),
        } for r in rows["records"]]

        return {
            "update_set": {
                "sys_id": set_sysid,
                "name": header.get("name"),
                "state": header.get("state"),
                "application": header.get("application") or header.get("scope"),
                "release_date": header.get("release_date"),
                "description": header.get("description"),
                "kind": table,  # sys_update_set (local) | sys_remote_update_set
            },
            "updates": updates,
            "page": {"offset": offset, "limit": limit,
                     "returned": len(updates), "more": rows["more"]},
        }

    def _resolve_update_set(self, identifier: str):
        """Return (header_dict, table) or (None, None) if not found, or
        (candidates_list, None) if a name matches >1 set across both tables."""
        ident = identifier.strip()
        if _looks_like_sys_id(ident):
            for table in _UPDATE_SET_TABLES:
                rec = self._client.get(table, ident)
                if rec:
                    return rec, table
            return None, None
        # name lookup across both tables
        candidates = []
        for table in _UPDATE_SET_TABLES:
            res = self._client.list(table, query=f"name={ident}", limit=10)
            for r in res.records:
                candidates.append({"sys_id": r.get("sys_id"),
                                   "name": r.get("name"), "table": table, "_row": r})
        if not candidates:
            return None, None
        if len(candidates) > 1:
            return [{k: c[k] for k in ("sys_id", "name", "table")}
                    for c in candidates], None
        c = candidates[0]
        return c["_row"], c["table"]

    # --- R2: sn_app(get) -----------------------------------------------------
    def get_app(self, identifier: str, *, offset: int = 0,
                limit: int = _DEFAULT_PAGE) -> dict:
        check_read(self._active())
        ident = identifier.strip()
        if _looks_like_sys_id(ident):
            app = self._client.get("sys_app", ident)
        else:
            res = self._client.list("sys_app", query=f"scope={ident}", limit=10)
            recs = res.records
            if len(recs) > 1:
                return {"ambiguous": [{"sys_id": r.get("sys_id"),
                                       "scope": r.get("scope"),
                                       "name": r.get("name")} for r in recs]}
            app = recs[0] if recs else None
        if not app:
            return {"not_found": identifier}

        app_sysid = app.get("sys_id")
        rows = self._list_paged(
            "sys_metadata", f"sys_scope={app_sysid}", offset, limit,
            fields=["sys_id", "sys_class_name", "sys_name",
                    "sys_updated_on", "sys_updated_by"])
        inventory: dict = {}
        for r in rows["records"]:
            t = r.get("sys_class_name") or "unknown"
            bucket = inventory.setdefault(t, {"count": 0, "rows": []})
            bucket["count"] += 1
            bucket["rows"].append({
                "name": r.get("sys_name"),
                "sys_id": r.get("sys_id"),
                "updated_on": r.get("sys_updated_on"),
                "updated_by": r.get("sys_updated_by"),
            })

        return {
            "app": {
                "sys_id": app_sysid,
                "name": app.get("name"),
                "scope": app.get("scope"),
                "version": app.get("version"),
                "vendor": app.get("vendor"),
                "short_description": app.get("short_description"),
            },
            "inventory": inventory,
            "page": {"offset": offset, "limit": limit,
                     "returned": len(rows["records"]), "more": rows["more"]},
        }

    # --- paging helper -------------------------------------------------------
    def _list_paged(self, table: str, query: str, offset: int, limit: int,
                    fields: Optional[list[str]] = None) -> dict:
        """Offset+limit page. The client does not expose sysparm_offset, so fetch
        offset+limit rows and slice the window; the client's truncation flag (it
        requests one extra row) tells us whether more rows exist beyond the fetch."""
        fetch = offset + limit
        res = self._client.list(table, query=query, fields=fields, limit=fetch)
        window = res.records[offset:offset + limit]
        more = res.truncated or (len(res.records) > offset + limit)
        return {"records": window, "more": more}
