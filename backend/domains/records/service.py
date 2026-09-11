"""B2/B5/B6 — records domain: sn_record, sn_bulk, sn_add_worknote.

- get/list → read gate → Table API.
- update/delete → three-gate write check → Table API.
- create → three-gate write check; a SCOPED table routes through the provisioner
  (raw Table API scoped create is refused, since it would land in Global).
- sn_bulk → same gating per item; creates batched through the provisioner.
- sn_add_worknote → an update to a journal field (needs `update`).
"""
from __future__ import annotations

from typing import Callable, Optional

from ...shared.config import Config, Instance
from ...shared.permissions import check_read, check_write
from ...shared.servicenow.client import ServiceNowClient
from ..audit.service import AuditService
from ..provisioner.service import ProvisionerService


def default_is_scoped(table: str) -> bool:
    """Heuristic: scoped-app tables carry a vendor prefix (x_<scope>_...)."""
    return table.startswith("x_")


class RecordsService:
    def __init__(self, config: Config, client: ServiceNowClient,
                 provisioner: ProvisionerService, audit: AuditService,
                 *, is_scoped: Callable[[str], bool] = default_is_scoped):
        self._config = config
        self._client = client
        self._provisioner = provisioner
        self._audit = audit
        self._is_scoped = is_scoped

    # --- reads ---------------------------------------------------------------
    def get(self, table: str, sys_id: str, fields: Optional[list[str]] = None) -> Optional[dict]:
        check_read(self._active())
        return self._client.get(table, sys_id, fields)

    def list(self, table: str, query: str = "", fields: Optional[list[str]] = None,
             limit: Optional[int] = None) -> dict:
        check_read(self._active())
        res = self._client.list(table, query, fields, limit)
        return {"records": res.records, "truncated": res.truncated}

    # --- writes --------------------------------------------------------------
    def create(self, table: str, data: dict, *, scope_sysid: Optional[str] = None,
               update_set_sysid: Optional[str] = None) -> dict:
        inst = self._active()
        check_write(self._config, inst, "create", table)
        if self._is_scoped(table):
            # scoped create MUST go through the provisioner
            results = self._provisioner.provision(
                [{"table": table, "data": data}],
                scope_sysid=scope_sysid, update_set_sysid=update_set_sysid,
                instance_name=inst.name,
            )
            r = results[0]
            self._audit.record(instance=inst.name, tool="sn_record", op="create",
                               table=table, sys_id=r.get("sys_id", ""),
                               scope=r.get("scope", ""), update_set=r.get("update_set", ""),
                               outcome="success" if not r.get("error") else "failure",
                               request={"table": table, "data": data}, response=r)
            return r
        # global table via Table API
        rec = self._client.insert(table, data)
        self._audit.record(instance=inst.name, tool="sn_record", op="create",
                           table=table, sys_id=rec.get("sys_id", ""),
                           request=data, response=rec)
        return rec

    def update(self, table: str, sys_id: str, data: dict) -> dict:
        inst = self._active()
        check_write(self._config, inst, "update", table)
        rec = self._client.update(table, sys_id, data)
        self._audit.record(instance=inst.name, tool="sn_record", op="update",
                           table=table, sys_id=sys_id,
                           request=data, response=rec)
        return rec

    def delete(self, table: str, sys_id: str) -> None:
        inst = self._active()
        check_write(self._config, inst, "delete", table)
        self._client.delete(table, sys_id)
        self._audit.record(instance=inst.name, tool="sn_record", op="delete",
                           table=table, sys_id=sys_id,
                           request={"sys_id": sys_id}, response={})

    def add_worknote(self, table: str, sys_id: str, note: str,
                     field: str = "work_notes") -> dict:
        # a journal-field append is an update; needs `update` permission via update()
        return self.update(table, sys_id, {field: note})

    # --- bulk ----------------------------------------------------------------
    def bulk(self, op: str, items: list[dict], *, scope_sysid: Optional[str] = None,
             update_set_sysid: Optional[str] = None) -> list[dict]:
        inst = self._active()
        if op == "create":
            # gate every table first
            for it in items:
                check_write(self._config, inst, "create", it["table"])
            scoped = [it for it in items if self._is_scoped(it["table"])]
            globals_ = [it for it in items if not self._is_scoped(it["table"])]
            out: list[dict] = []
            if scoped:
                out += self._provisioner.provision(
                    [{"table": it["table"], "data": it["data"]} for it in scoped],
                    scope_sysid=scope_sysid, update_set_sysid=update_set_sysid,
                    instance_name=inst.name,
                )
            for it in globals_:
                out.append(self._client.insert(it["table"], it["data"]))
            return out
        if op in ("update", "delete"):
            out = []
            for it in items:
                check_write(self._config, inst, op, it["table"])
                if op == "update":
                    out.append(self._client.update(it["table"], it["sys_id"], it["data"]))
                else:
                    self._client.delete(it["table"], it["sys_id"])
                    out.append({"table": it["table"], "sys_id": it["sys_id"], "deleted": True})
            return out
        raise ValueError(f"bulk op must be create/update/delete, got '{op}'")

    def _active(self) -> Instance:
        return self._config.get_active()
