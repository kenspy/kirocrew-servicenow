# Portable MCP launch paths: resolved

Status: RESOLVED.

The app and agent manifests used to hard-code a machine-specific interpreter and
script path, which broke for other users, other architectures and Windows.

What replaced it:
- `app.json` and every `agents/*.json` ship a bare `python3` command and a relative
  script path (`backend/mcp_tools/<server>.py`).
- At app load, `_heal_mcp_server_path` (app manifest) and `_heal_agent_mcp_paths`
  (agents) in `backend/routes.py` rewrite the script path to the install's real absolute
  path and replace a bare or missing interpreter with the gateway's own `sys.executable`.
  Both are idempotent and derive everything from the file's real location.
- Outbound HTTPS uses certifi's CA bundle when available, so a CA-less system Python no
  longer breaks the token handshake.

Still to verify: a fresh install on Windows and on an Intel Mac, including whether the
heal runs before the agents are first launched (if not, one disable/enable fixes it).

Do not reintroduce absolute paths or a username in any manifest or doc.
