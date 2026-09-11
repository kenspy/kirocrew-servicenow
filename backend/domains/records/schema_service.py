"""B8 — schema + ATF reads: sn_describe_table, sn_get_atf_results.

Both are read-tier (gate on the active instance's read permission at the tool layer).
"""
from __future__ import annotations

from typing import Optional

from ...shared import sysid
from ...shared.servicenow.client import ServiceNowClient


class SchemaService:
    def __init__(self, client: ServiceNowClient):
        self._client = client

    def describe_table(self, table: str) -> dict:
        cols = self._client.list(
            "sys_dictionary",
            query=sysid.and_(sysid.eq("name", table), "elementISNOTEMPTY"),
            fields=["element", "internal_type", "reference", "read_only"],
            limit=1000,
        ).records
        tracked = self._is_update_set_tracked(table)
        return {
            "table": table,
            "update_set_tracked": tracked,
            "columns": [
                {"name": c.get("element"),
                 "type": _ref(c.get("internal_type")),
                 "reference": _ref(c.get("reference")),
                 "read_only": c.get("read_only") in ("true", True)}
                for c in cols
            ],
        }

    def _is_update_set_tracked(self, table: str) -> bool:
        rows = self._client.list(
            "sys_update_object", query=sysid.eq("name", table),
            fields=["sys_id"], limit=1,
        ).records
        return bool(rows)

    def get_atf_results(self, suite_sysid: Optional[str] = None) -> dict:
        q = ""
        if suite_sysid:
            sysid.require_sysid(suite_sysid, field="suite")
            q = sysid.eq("test_suite", suite_sysid)
        rows = self._client.list(
            "sys_atf_test_suite_result", query=q,
            fields=["sys_id", "test_suite", "status", "passed", "failed", "sys_created_on"],
            limit=20,
        ).records
        return {
            "results": [
                {"sys_id": r.get("sys_id"), "suite": _ref(r.get("test_suite")),
                 "status": r.get("status"), "passed": _num(r.get("passed")),
                 "failed": _num(r.get("failed")), "run_at": r.get("sys_created_on")}
                for r in rows
            ]
        }


def _ref(value):
    if isinstance(value, dict):
        return value.get("value", "")
    return value or ""


def _num(value) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return 0
