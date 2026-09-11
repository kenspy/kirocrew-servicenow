"""B3 — flows domain: discover and read Flow Designer flows.

- list: cheap index over sys_hub_flow.
- get: assemble the flow graph — trigger + ordered actions + subflows (depth-bounded,
  cycle-guarded) + connection ALIASES only (never secret values). Classic Workflows
  (wf_workflow) are detected and flagged, not misread.
"""
from __future__ import annotations

from typing import Optional

from ...shared import sysid
from ...shared.servicenow.client import ServiceNowClient

MAX_DEPTH = 3

# Fields we will never read off sys_connection (they carry secrets).
_SECRET_FIELDS = {"password", "credential", "token", "client_secret"}


class FlowsService:
    def __init__(self, client: ServiceNowClient):
        self._client = client

    def list(self, *, query: str = "", scope: str = "", active: Optional[bool] = None,
             trigger_type: str = "", limit: int = 100) -> dict:
        clauses = []
        if scope:
            clauses.append(sysid.eq("sys_scope", scope))
        if active is not None:
            clauses.append(sysid.eq("active", "true" if active else "false"))
        if trigger_type:
            clauses.append(sysid.eq("trigger_type", trigger_type))
        if query:
            clauses.append(query)
        res = self._client.list("sys_hub_flow", query=sysid.and_(*clauses),
                                fields=["sys_id", "name", "sys_scope", "active",
                                        "trigger_type"], limit=limit)
        return {
            "flows": [
                {
                    "sys_id": r.get("sys_id"),
                    "name": r.get("name"),
                    "scope": _ref(r.get("sys_scope")),
                    "active": r.get("active") in ("true", True),
                    "trigger_type": r.get("trigger_type"),
                    "step_count": self._step_count(r.get("sys_id")),
                }
                for r in res.records
            ],
            "truncated": res.truncated,
        }

    def get(self, identifier: str, *, depth: int = 1, include_io: bool = True,
            include_inactive: bool = False, format: str = "tree") -> dict:
        depth = max(0, min(depth, MAX_DEPTH))
        seen: set[str] = set()
        graph = self._read_flow(identifier, depth, include_io, include_inactive, seen)
        graph["format"] = format
        return graph

    # --- internals -----------------------------------------------------------
    def _resolve_flow_sysid(self, identifier: str) -> Optional[dict]:
        if sysid.is_sysid(identifier):
            return self._client.get("sys_hub_flow", identifier)
        res = self._client.list("sys_hub_flow", query=sysid.eq("internal_name", identifier),
                                limit=2)
        return res.records[0] if res.records else None

    def _read_flow(self, identifier: str, depth: int, include_io: bool,
                   include_inactive: bool, seen: set[str]) -> dict:
        # Classic Workflow detection: a wf_workflow reference is a different engine.
        if sysid.is_sysid(identifier):
            wf = self._client.get("wf_workflow", identifier,
                                  fields=["sys_id", "name"])
            if wf:
                return {"kind": "classic_workflow", "sys_id": wf["sys_id"],
                        "name": wf.get("name"),
                        "note": "Classic Workflow (wf_workflow) — different engine; not expanded"}

        flow = self._resolve_flow_sysid(identifier)
        if not flow:
            return {"error": f"flow '{identifier[:8]}…' not found"}

        fsid = flow["sys_id"]
        if fsid in seen:
            return {"kind": "flow", "sys_id": fsid, "name": flow.get("name"),
                    "truncated": True, "note": "cycle guard: already expanded"}
        seen.add(fsid)

        steps, subflows, unresolved = self._read_steps(
            fsid, depth, include_io, include_inactive, seen
        )
        return {
            "kind": "flow",
            "sys_id": fsid,
            "name": flow.get("name"),
            "scope": _ref(flow.get("sys_scope")),
            "active": flow.get("active") in ("true", True),
            "trigger": self._read_trigger(fsid),
            "steps": steps,
            "subflows": subflows,
            "connections": self._read_connections(fsid),
            "unresolved": unresolved,
            "truncated": False,
        }

    def _read_steps(self, flow_sysid, depth, include_io, include_inactive, seen):
        q = sysid.eq("flow", flow_sysid)
        if not include_inactive:
            q = sysid.and_(q, sysid.eq("active", "true"))
        rows = self._client.list("sys_hub_action_instance", query=q,
                                 limit=500).records
        rows.sort(key=lambda r: _num(r.get("order")))
        steps, subflows, unresolved = [], [], []
        for r in rows:
            action_type = _ref(r.get("action_type_id")) or r.get("action_type") or ""
            step = {
                "order": _num(r.get("order")),
                "label": r.get("label") or r.get("name"),
                "action_type": action_type,
                "logic": r.get("flow_logic") or "",
            }
            if include_io:
                step["io"] = self._read_io(r.get("sys_id"))
            # subflow call → recurse if depth remains
            sub_target = r.get("sub_flow") or r.get("subflow")
            if sub_target:
                if depth > 0:
                    subflows.append(
                        self._read_flow(_ref(sub_target), depth - 1, include_io,
                                        include_inactive, seen)
                    )
                else:
                    subflows.append({"kind": "flow", "sys_id": _ref(sub_target),
                                     "truncated": True, "note": "depth limit reached"})
            # a custom scripted action we can't fully introspect
            if r.get("custom") and not action_type:
                unresolved.append({"sys_id": r.get("sys_id"),
                                   "reason": "custom action type not introspectable"})
            steps.append(step)
        return steps, subflows, unresolved

    def _read_trigger(self, flow_sysid) -> dict:
        rows = self._client.list("sys_hub_trigger_instance",
                                 query=sysid.eq("flow", flow_sysid), limit=1).records
        if not rows:
            return {}
        t = rows[0]
        return {"type": t.get("trigger_type"), "table": t.get("table"),
                "condition": t.get("condition")}

    def _read_io(self, action_instance_sysid) -> dict:
        rows = self._client.list("sys_variable_value",
                                 query=sysid.eq("document_key", action_instance_sysid),
                                 limit=100).records
        return {r.get("variable"): r.get("value") for r in rows if r.get("variable")}

    def _read_connections(self, flow_sysid) -> list[dict]:
        # Surface connection/credential ALIASES only — never secret fields.
        rows = self._client.list("sys_alias", query=sysid.eq("flow", flow_sysid),
                                 fields=["sys_id", "name", "type"], limit=100).records
        return [{"sys_id": r.get("sys_id"), "alias": r.get("name"), "type": r.get("type")}
                for r in rows]

    def _step_count(self, flow_sysid) -> int:
        if not flow_sysid:
            return 0
        return len(self._client.list("sys_hub_action_instance",
                                     query=sysid.eq("flow", flow_sysid),
                                     fields=["sys_id"], limit=500).records)


def _ref(value):
    """ServiceNow reference fields serialize as {'value': sysid, 'link': url} or a bare string."""
    if isinstance(value, dict):
        return value.get("value", "")
    return value or ""


def _num(value) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return 0
