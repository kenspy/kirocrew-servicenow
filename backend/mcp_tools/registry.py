"""C1 — MCP tool registry for ServiceNow Developer.

Defines the sn_* tools and a transport-independent dispatch that calls into the
container's domain services. server.py wraps this in the MCP stdio protocol; tests
drive `dispatch()` directly.
"""
from __future__ import annotations

from typing import Any

from ..container import get_container

# Tool schemas (name -> JSON schema for inputs). Kept compact; the MCP wrapper
# advertises these in tools/list.
TOOLS: dict[str, dict] = {
    "sn_record": {
        "description": "Get/list/create/update/delete a ServiceNow record on the active instance. "
                       "Scoped creates route through the provisioner automatically.",
        "input": {"op": "get|list|create|update|delete", "table": "str",
                  "sys_id": "str?", "data": "obj?", "query": "str?",
                  "fields": "list?", "limit": "int?",
                  "scope_sysid": "sysid?", "update_set_sysid": "sysid?"},
    },
    "sn_bulk": {
        "description": "Bulk create/update/delete records; bulk creates batch through the provisioner.",
        "input": {"op": "create|update|delete", "items": "list",
                  "scope_sysid": "sysid?", "update_set_sysid": "sysid?"},
    },
    "sn_add_worknote": {
        "description": "Append a work note (journal field) to a record. Needs update permission.",
        "input": {"table": "str", "sys_id": "str", "note": "str", "field": "str?"},
    },
    "sn_flow": {
        "description": "List flows (cheap index) or get one flow's graph (recursive, cycle-guarded).",
        "input": {"op": "get|list", "identifier": "str?", "query": "str?",
                  "scope": "str?", "active": "bool?", "depth": "int?", "format": "str?"},
    },
    "sn_describe_table": {
        "description": "Describe a table's columns/references and whether it is update-set tracked.",
        "input": {"table": "str"},
    },
    "sn_get_atf_results": {
        "description": "Read recent ATF test-suite run results.",
        "input": {"suite_sysid": "sysid?"},
    },
    "sn_run_atf_suite": {
        "description": "Execute an existing ATF test suite (write tier).",
        "input": {"sys_id": "sysid"},
    },
    "sn_whoami": {
        "description": "Report active instance, roles, CRUD permissions, and provisioner install state.",
        "input": {},
    },
    "sn_audit_log": {
        "description": "Read the app's own instance-tagged write-audit trail.",
        "input": {"instance": "str?", "table": "str?", "op": "str?", "outcome": "str?"},
    },
    "sn_update_set": {
        "description": "Get one update set (local or remote) and its captured updates "
                       "(sys_update_xml), each payload redacted + capped. Reviewing a "
                       "delivered/exported app = reviewing its update set. Read-only; "
                       "paged. Use sn_record(list, table='sys_update_set'|'sys_remote_update_set') "
                       "to find sets first.",
        "input": {"identifier": "str", "offset": "int?", "limit": "int?"},
    },
    "sn_app": {
        "description": "Get one scoped application by scope (e.g. x_acme_snapcomms) or "
                       "sys_app sys_id, with a grouped inventory of its artifacts "
                       "(sys_metadata by type). Inventory only — fetch a specific "
                       "artifact's body via sn_record(get). Read-only; paged.",
        "input": {"identifier": "str", "offset": "int?", "limit": "int?"},
    },
}


def dispatch(tool: str, args: dict[str, Any]) -> Any:
    """Route a tool call to the appropriate domain service. Errors propagate as
    exceptions; the MCP wrapper converts them to structured tool errors."""
    c = get_container()

    if tool == "sn_whoami":
        return c.whoami()

    if tool == "sn_audit_log":
        return {"entries": c.audit.query(
            instance=args.get("instance", ""), table=args.get("table", ""),
            op=args.get("op", ""), outcome=args.get("outcome", ""))}

    if tool == "sn_record":
        rec = c.records()
        op = args["op"]
        if op == "get":
            return rec.get(args["table"], args["sys_id"], args.get("fields"))
        if op == "list":
            return rec.list(args["table"], args.get("query", ""), args.get("fields"),
                            args.get("limit"))
        if op == "create":
            return rec.create(args["table"], args["data"],
                              scope_sysid=args.get("scope_sysid"),
                              update_set_sysid=args.get("update_set_sysid"))
        if op == "update":
            return rec.update(args["table"], args["sys_id"], args["data"])
        if op == "delete":
            rec.delete(args["table"], args["sys_id"])
            return {"deleted": True, "table": args["table"], "sys_id": args["sys_id"]}
        raise ValueError(f"sn_record: unknown op '{op}'")

    if tool == "sn_bulk":
        return {"results": c.records().bulk(
            args["op"], args["items"],
            scope_sysid=args.get("scope_sysid"),
            update_set_sysid=args.get("update_set_sysid"))}

    if tool == "sn_add_worknote":
        return c.records().add_worknote(args["table"], args["sys_id"], args["note"],
                                        args.get("field", "work_notes"))

    if tool == "sn_flow":
        flows = c.flows()
        if args.get("op", "list") == "list":
            return flows.list(query=args.get("query", ""), scope=args.get("scope", ""),
                              active=args.get("active"), limit=args.get("limit", 100))
        return flows.get(args["identifier"], depth=args.get("depth", 1),
                         include_io=args.get("include_io", True),
                         format=args.get("format", "tree"))

    if tool == "sn_describe_table":
        return c.schema().describe_table(args["table"])

    if tool == "sn_update_set":
        return c.review().get_update_set(
            args["identifier"],
            offset=int(args.get("offset", 0)),
            limit=int(args.get("limit", 50)))

    if tool == "sn_app":
        return c.review().get_app(
            args["identifier"],
            offset=int(args.get("offset", 0)),
            limit=int(args.get("limit", 50)))

    if tool == "sn_get_atf_results":
        return c.schema().get_atf_results(args.get("suite_sysid"))

    if tool == "sn_run_atf_suite":
        # execute an existing suite by inserting a run record (write tier)
        return c.records().create("sys_atf_test_suite_run",
                                  {"test_suite": args["sys_id"]})

    raise ValueError(f"unknown tool '{tool}'")
