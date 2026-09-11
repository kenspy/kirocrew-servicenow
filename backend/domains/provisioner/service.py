"""B4 — provisioner caller: route scoped creates through the ServiceNow-side Scripted REST.

The instance-side resource sets application scope (and update set) server-side, inserts
in one transaction, and returns per-record results. This caller validates sys_ids,
invokes it, then performs verify-after-op (re-query each created record, confirm scope).
"""
from __future__ import annotations

from typing import Optional

from ...shared import sysid
from ...shared.servicenow.client import ServiceNowClient
from ...shared.servicenow.errors import ProvisionerMissing, ServiceNowError

# The global-scope provisioner endpoint installed via the bundled update set.
PROVISIONER_PATH = "/api/x_kcrew_snd/provisioner/provision"


class ProvisionerService:
    def __init__(self, client: ServiceNowClient, *, installed: bool = True,
                 path: str = PROVISIONER_PATH):
        self._client = client
        self._installed = installed
        self._path = path

    def provision(self, records: list[dict], *, scope_sysid: Optional[str] = None,
                  update_set_sysid: Optional[str] = None, instance_name: str = "") -> list[dict]:
        """Create *records* [{table, data}] in one server transaction under scope/update set.

        Returns per-record results: {table, sys_id?, scope?, update_set?, verified, error?}.
        """
        if not self._installed:
            raise ProvisionerMissing(instance_name)
        if scope_sysid is not None:
            sysid.require_sysid(scope_sysid, field="scope")
        if update_set_sysid is not None:
            sysid.require_sysid(update_set_sysid, field="update_set")

        payload = {
            "records": records,
            "scope_sysid": scope_sysid,
            "update_set_sysid": update_set_sysid,
        }
        resp = self._client.post(self._path, payload)
        results = resp.get("result", resp) if isinstance(resp, dict) else resp
        if not isinstance(results, list):
            raise ServiceNowError("provisioner returned an unexpected shape")

        # verify-after-op: re-query each created record and confirm scope landed
        for r in results:
            if r.get("error") or not r.get("sys_id"):
                r["verified"] = False
                continue
            r["verified"] = self._verify(r["table"], r["sys_id"], r.get("scope", ""))
        return results

    def _verify(self, table: str, created_sys_id: str, expected_scope: str) -> bool:
        try:
            rec = self._client.get(table, created_sys_id,
                                   fields=["sys_id", "sys_scope", "sys_updated_on"])
        except ServiceNowError:
            return False
        if not rec:
            return False
        if expected_scope and rec.get("sys_scope") not in (expected_scope, {"value": expected_scope}):
            # sys_scope may serialize as a reference dict; accept either form
            scope_val = rec.get("sys_scope")
            if isinstance(scope_val, dict):
                return scope_val.get("value") == expected_scope
            return scope_val == expected_scope
        return bool(rec.get("sys_updated_on"))
