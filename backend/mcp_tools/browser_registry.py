"""Shared registry for browser sessions (IPC between browser_server.py and routes.py).

The registry is a JSON file in $KIROCREW_SCRATCH/browser-sessions/registry.json.
The browser MCP server writes session entries; the app routes process reads them.
All writes are atomic (write-to-tmp + os.replace) to avoid partial reads.
"""
from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from pathlib import Path


def registry_path() -> Path:
    """Return the shared browser-sessions registry path.

    Uses the app data directory (~/.kiro/crew/app-data/servicenow/) so both
    the @browser MCP server process and the routes process (which have different
    KIROCREW_SCRATCH runtime IDs) read/write the same file.
    """
    # Mirror the same store logic as container.py so we land in the same dir.
    # KIROCREW_APP_STORAGE env var is the app's override; default is app-data/<slug>.
    store_override = os.environ.get("KIROCREW_APP_STORAGE")
    if store_override:
        base = Path(store_override)
    else:
        base = Path.home() / ".kiro" / "crew" / "app-data" / "servicenow"
    p = base / "browser-sessions" / "registry.json"
    p.parent.mkdir(parents=True, exist_ok=True)
    return p


def read_registry() -> dict:
    """Return the parsed registry dict; empty dict if file is missing or corrupt."""
    p = registry_path()
    if not p.exists():
        return {}
    try:
        return json.loads(p.read_text())
    except (OSError, ValueError):
        return {}


def write_registry(data: dict) -> None:
    """Atomically write the registry dict to disk."""
    p = registry_path()
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=2, default=str))
    os.replace(tmp, p)


def upsert_session(entry: dict) -> None:
    """Insert or update a session entry keyed by entry['session_id']."""
    data = read_registry()
    sessions = data.get("sessions", {})
    sid = entry["session_id"]
    sessions[sid] = {**sessions.get(sid, {}), **entry}
    data["sessions"] = sessions
    write_registry(data)


def update_session(session_id: str, **kwargs) -> None:
    """Update specific fields on an existing session entry."""
    data = read_registry()
    sessions = data.get("sessions", {})
    if session_id in sessions:
        sessions[session_id].update(kwargs)
        data["sessions"] = sessions
        write_registry(data)


def remove_session(session_id: str) -> None:
    """Remove a session entry, leaving others intact."""
    data = read_registry()
    sessions = data.get("sessions", {})
    sessions.pop(session_id, None)
    data["sessions"] = sessions
    write_registry(data)


def set_stop_requested(session_id: str) -> None:
    """Set stop_requested=True on a session; the MCP server polls and closes it."""
    update_session(session_id, stop_requested=True)


def list_sessions() -> list[dict]:
    """Return all active session entries as a list."""
    data = read_registry()
    return list(data.get("sessions", {}).values())


def get_session(session_id: str) -> dict | None:
    """Return a single session entry or None if not found."""
    data = read_registry()
    return data.get("sessions", {}).get(session_id)


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()
