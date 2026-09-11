"""C1 — stdio MCP server for ServiceNow Developer.

A minimal JSON-RPC-over-stdio MCP server (stdlib-only) exposing the sn_* tools from
registry.py. Registered in app.json's mcpServers as a command-based stdio entry:

    "mcpServers": {
      "servicenow": { "command": "python", "args": ["-m", "backend.mcp_tools.server"] }
    }

Implements: initialize, tools/list, tools/call. Tool errors are returned as structured
results (isError=true) rather than crashing the turn.
"""
from __future__ import annotations

import json
import os
import sys
import traceback

# Make the app root importable regardless of how we were launched. The gateway
# spawns app MCP servers without setting cwd/PYTHONPATH to the app root (only the
# `kirocrew` host CLI gets that), so `-m backend.mcp_tools.server` raised
# `No module named 'backend'`. Running this file BY ABSOLUTE PATH plus this
# bootstrap resolves `backend.*` from anywhere. server.py is at
# <app_root>/backend/mcp_tools/server.py, so the app root is three levels up.
_APP_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if _APP_ROOT not in sys.path:
    sys.path.insert(0, _APP_ROOT)

from backend.mcp_tools.registry import TOOLS, dispatch  # noqa: E402

PROTOCOL_VERSION = "2025-06-18"


def _result(id_, payload):
    return {"jsonrpc": "2.0", "id": id_, "result": payload}


def _error(id_, code, message):
    return {"jsonrpc": "2.0", "id": id_, "error": {"code": code, "message": message}}


def _shape_to_schema(shape: dict) -> tuple[dict, list]:
    """Convert the compact x-shape DSL into real JSON-Schema properties + required.

    MCP clients marshal a tool call's arguments against inputSchema.properties;
    an empty properties map makes the client forward NO arguments, so the handler
    sees none (e.g. KeyError: 'op'). We therefore emit proper properties/required.

    DSL tokens (value strings):
      "a|b|c"  -> enum of those string literals (required)
      "str"    -> {"type":"string"}        "str?"  -> optional string
      "int"    -> {"type":"integer"}       "int?"  -> optional integer
      "bool"   -> {"type":"boolean"}       "bool?" -> optional boolean
      "obj"    -> {"type":"object"}        "obj?"  -> optional object
      "list"   -> {"type":"array"}         "list?" -> optional array
      "sysid"  -> {"type":"string"}        "sysid?"-> optional string
    A trailing "?" marks the field optional; anything without "?" is required.
    """
    type_map = {
        "str": "string", "int": "integer", "bool": "boolean",
        "obj": "object", "list": "array", "sysid": "string",
    }
    props: dict = {}
    required: list = []
    for key, token in (shape or {}).items():
        optional = token.endswith("?")
        base = token[:-1] if optional else token
        if "|" in base:
            prop = {"type": "string", "enum": base.split("|")}
        else:
            prop = {"type": type_map.get(base, "string")}
        props[key] = prop
        if not optional:
            required.append(key)
    return props, required


def _tools_list_payload():
    tools = []
    for name, spec in TOOLS.items():
        props, required = _shape_to_schema(spec["input"])
        schema = {"type": "object", "properties": props, "x-shape": spec["input"]}
        if required:
            schema["required"] = required
        tools.append({
            "name": name,
            "description": spec["description"],
            "inputSchema": schema,
        })
    return {"tools": tools}


def handle(request: dict) -> dict | None:
    method = request.get("method")
    id_ = request.get("id")
    if method == "initialize":
        return _result(id_, {
            "protocolVersion": PROTOCOL_VERSION,
            "capabilities": {"tools": {}},
            "serverInfo": {"name": "core", "version": "0.1.0"},
        })
    if method == "notifications/initialized":
        return None  # notification, no response
    if method == "tools/list":
        return _result(id_, _tools_list_payload())
    if method == "tools/call":
        params = request.get("params", {})
        name = params.get("name")
        args = params.get("arguments", {})
        if name not in TOOLS:
            return _error(id_, -32601, f"unknown tool '{name}'")
        try:
            out = dispatch(name, args)
            return _result(id_, {
                "content": [{"type": "text", "text": json.dumps(out, default=str)}],
                "isError": False,
            })
        except Exception as exc:  # structured tool error, secret-free by construction
            return _result(id_, {
                "content": [{"type": "text", "text": f"{type(exc).__name__}: {exc}"}],
                "isError": True,
            })
    return _error(id_, -32601, f"unknown method '{method}'")


def main() -> None:  # pragma: no cover - I/O loop
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except json.JSONDecodeError:
            continue
        resp = handle(req)
        if resp is not None:
            sys.stdout.write(json.dumps(resp) + "\n")
            sys.stdout.flush()


if __name__ == "__main__":  # pragma: no cover
    main()
