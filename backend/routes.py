"""C2 — backend HTTP routes (external-app contract).

register_routes() returns a list[AppRoute]; each path is relative and mounted under
/api/apps/servicenow. Handlers are async (request, ctx) -> web.Response.

Routes back the UI (instance switcher, connection/safety status, activity log). They
share the same domain services the MCP tools use, via the app container.
"""
from __future__ import annotations

import json
import os

try:  # aiohttp + AppRoute are provided by the gateway at load time
    from aiohttp import web
    from kiro_crew.apps.route_registry import AppRoute
except Exception:  # pragma: no cover - allows import under plain pytest
    web = None  # type: ignore
    AppRoute = None  # type: ignore

from .container import get_container, _secret


def _json(data, status=200):
    return web.json_response(data, status=status)


SECRET_MASK = "***************"

# Cache for bundled agent configs — parsed once at first request, never changes
# at runtime (agent JSON files are only reloaded on gateway restart).
_agents_cache: list | None = None


async def list_instances(request, ctx):
    c = get_container()
    instances = c.instances.list()
    # Signal that a secret is saved WITHOUT returning it: replace the (never-present)
    # secret with a fixed mask when one exists. The form shows the mask; on save, an
    # unchanged mask means "keep existing", anything else is a new secret.
    for inst in instances:
        kind = (inst.get("auth") or {}).get("kind")
        secret_key = "password" if kind == "basic" else "client_secret"
        inst["secret_masked"] = SECRET_MASK if c.has_secret(inst["id"], secret_key) else ""
        # Impersonator (browser-lane) credential: username is NOT secret (plaintext),
        # password is presence-only via the mask sentinel — never the real value.
        inst["tester_username"] = _secret(inst["id"], "tester_username")
        inst["tester_password_masked"] = (
            SECRET_MASK if c.has_secret(inst["id"], "tester_password") else ""
        )
    return _json({"instances": instances,
                  "active": c.config.active_instance_id})


async def set_active(request, ctx):
    body = await request.json()
    c = get_container()
    c.instances.set_active(body["id"])
    c.save()
    return _json({"active": c.config.active_instance_id})


async def deactivate(request, ctx):
    """Clear the active instance so no instance is targeted by tools."""
    c = get_container()
    c.instances.deactivate()
    c.save()
    return _json({"active": c.config.active_instance_id})


async def set_permissions(request, ctx):
    body = await request.json()
    c = get_container()
    perms = {k: v for k, v in body.items() if k in ("read", "create", "update", "delete")}
    d = c.instances.set_permissions(body["id"], **perms)
    c.save()
    return _json(d)


async def delete_instance(request, ctx):
    """Delete an instance and its stored secrets."""
    body = await request.json()
    c = get_container()
    instance_id = body["id"]
    c.instances.remove(instance_id)
    c.delete_instance_secrets(instance_id)
    c.save()
    return _json({"deleted": instance_id, "active": c.config.active_instance_id})


async def rename_instance(request, ctx):
    """Rename an instance's label (id unchanged; secrets untouched)."""
    body = await request.json()
    c = get_container()
    c.instances.rename(body["id"], body["name"])
    c.save()
    return _json(c.config.get_instance(body["id"]).to_dict())


async def set_tester_credential(request, ctx):
    """Set/update the browser-lane impersonator credential for an existing instance
    (Impersonator tab). username is plaintext; password follows the mask-strip rule
    (unchanged sentinel = keep existing). Never returns the password."""
    body = await request.json()
    c = get_container()
    instance_id = body["id"]
    c.config.get_instance(instance_id)  # validate existence (raises KeyError -> 500)
    secrets = {}
    if body.get("tester_username") is not None:
        secrets["tester_username"] = body["tester_username"]
    if body.get("tester_password") and body["tester_password"] != SECRET_MASK:
        secrets["tester_password"] = body["tester_password"]
    if secrets:
        c.save_instance_secrets(instance_id, secrets)
    return _json({
        "id": instance_id,
        "tester_username": _secret(instance_id, "tester_username"),
        "tester_password_masked": SECRET_MASK if c.has_secret(instance_id, "tester_password") else "",
    })


async def clear_tester_credential(request, ctx):
    """Remove ONLY the impersonator credential (Impersonator-tab Clear), leaving the
    API-lane client_secret intact."""
    body = await request.json()
    c = get_container()
    instance_id = body["id"]
    c.delete_tester_credential(instance_id)
    return _json({"cleared": instance_id})


async def get_tester_credential(request, ctx):
    """Return the impersonator credential to the tester agent JUST-IN-TIME for a
    browser-lane login fill (design §4 option (a) — the platform cannot bridge a
    route into the agent's Playwright session, so the agent fills it itself).

    LEAK POSTURE: the value transits the agent's tool-call context for that one
    fill; it is NEVER used by the API lane and NEVER returned by list_instances.
    Refuses if no credential is set so the agent falls back to attach mode."""
    instance_id = request.query.get("id", "")
    c = get_container()
    if not c.has_secret(instance_id, "tester_password"):
        return _json({"error": "no tester credential set for this instance"}, status=404)
    return _json({
        "username": _secret(instance_id, "tester_username"),
        "password": _secret(instance_id, "tester_password"),
    })


async def status(request, ctx):
    """Connection/safety status for the active instance (from sn_whoami)."""
    c = get_container()
    return _json(c.whoami())


async def set_evidence_path(request, ctx):
    """Set or clear the evidence folder path for an instance.

    The evidence folder is the base directory where browser-lane test artifacts
    (videos and screenshots) are saved. The @browser MCP server creates two
    subdirectories underneath: sessions/video/ and sessions/screenshots/.
    Empty path clears the setting, reverting to $KIROCREW_SCRATCH (session temp).
    """
    body = await request.json()
    c = get_container()
    instance_id = body.get("id", "")
    evidence_path = body.get("evidence_path", "")
    try:
        d = c.instances.update_evidence_path(instance_id, evidence_path)
        c.save()
        return _json(d)
    except KeyError:
        return _json({"error": f"instance not found: {instance_id}"}, status=404)


async def activity_log(request, ctx):
    c = get_container()
    q = request.query

    def _num(key):
        v = q.get(key, "")
        try:
            return float(v) if v else None
        except (TypeError, ValueError):
            return None

    entries = c.audit.query(
        instance=q.get("instance", ""), table=q.get("table", ""),
        scope=q.get("scope", ""), op=q.get("op", ""), outcome=q.get("outcome", ""),
        since=_num("since"), until=_num("until"),
    )
    return _json({"entries": entries})


async def register_instance(request, ctx):
    """Register a new instance, OR update an existing one in place.

    If the payload carries an ``id`` that matches a registered instance, this is
    an EDIT: the instance's non-secret connection fields, secrets, and
    permissions are updated in place (no new instance is created). Otherwise a
    new instance is registered. Secrets are written to secure storage, never
    returned.
    """
    body = await request.json()
    c = get_container()

    existing_id = body.get("id")
    is_update = False
    if existing_id:
        try:
            c.instances.config.get_instance(existing_id)  # validates existence
            is_update = True
        except KeyError:
            is_update = False  # stale/unknown id → fall through to register

    if is_update:
        target_id = existing_id
        d = c.instances.update_auth(
            target_id,
            url=body.get("url", ""),
            auth_kind=body.get("auth_kind", ""),
            client_id=body.get("client_id", ""),
        )
    else:
        d = c.instances.register(
            body["name"], body["url"],
            auth_kind=body.get("auth_kind", "client_credentials"),
            client_id=body.get("client_id", ""),
            make_active=body.get("make_active", False),
        )
        target_id = d["id"]

    # persist any supplied secrets write-only, keyed by the instance id.
    # tester_password follows the mask-strip rule (unchanged sentinel is not a real
    # value); tester_username is plaintext. On update, blank secret fields are
    # simply omitted here → existing secrets are kept.
    secrets = {
        k: body[k] for k in ("client_secret", "username", "password")
        if body.get(k)
    }
    if body.get("tester_username"):
        secrets["tester_username"] = body["tester_username"]
    if body.get("tester_password") and body["tester_password"] != SECRET_MASK:
        secrets["tester_password"] = body["tester_password"]
    if secrets:
        c.save_instance_secrets(target_id, secrets)
    # apply supplied per-op permissions (register defaults read-on/writes-off)
    perms = body.get("permissions")
    if isinstance(perms, dict):
        d = c.instances.set_permissions(target_id, **{
            k: bool(v) for k, v in perms.items()
            if k in ("read", "create", "update", "delete")
        })
    c.save()
    return _json(d, status=200 if is_update else 201)


async def test_connection(request, ctx):
    """Probe an instance's connection/credentials WITHOUT saving it."""
    body = await request.json()
    c = get_container()
    result = c.test_connection(
        url=body["url"], auth_kind=body.get("auth_kind", "client_credentials"),
        client_id=body.get("client_id", ""),
        client_secret=body.get("client_secret", ""),
        username=body.get("username", ""), password=body.get("password", ""),
        instance_id=body.get("id", ""),
    )
    return _json(result)


async def instances_status(request, ctx):
    """Batched connection status for every registered instance (one call)."""
    c = get_container()
    return _json({"statuses": c.instances_status()})


def _agent_capability(cfg):
    """Resolve an agent's display posture tag.

    Prefers an explicit ``posture`` field on the agent config (the reliable
    source: real posture lives in the agent's prompt/role, not its tool grant).
    Falls back to the legacy allowedTools heuristic for configs that predate the
    field. This is a display hint only — the real gate is the per-instance CRUD
    permissions layered underneath.
    """
    explicit = (cfg.get("posture") or "").strip()
    if explicit:
        return explicit
    tools = set(cfg.get("allowedTools") or [])
    writes = {"@core/sn_record", "@core/sn_add_worknote", "@core/sn_bulk"}
    if tools & writes:
        return "write-capable"
    return "read-only"


async def list_agents(request, ctx):
    """List the app's bundled agent personas for the Agents card.

    Reads the manifest's agents[] entries and the referenced config files,
    returning name/description/capability. Fail-soft: a missing or malformed
    config is skipped rather than failing the whole list.

    Result is cached in _agents_cache after the first successful read — the
    agent manifest never changes at runtime (only on gateway restart), so
    re-reading it on every page load is pure waste.
    """
    global _agents_cache
    if _agents_cache is not None:
        return _json({"agents": _agents_cache})
    c = get_container()  # noqa: F841 - reserved for future per-instance agent hints
    # routes.py lives at <app_dir>/backend/routes.py, so the app root is two levels up.
    app_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    manifest_path = os.path.join(app_dir, "app.json")
    agents = []
    try:
        with open(manifest_path, "r", encoding="utf-8") as fh:
            manifest = json.load(fh)
        for rel in manifest.get("agents", []):
            cfg_path = os.path.join(app_dir, rel)
            try:
                with open(cfg_path, "r", encoding="utf-8") as fh:
                    cfg = json.load(fh)
                agents.append({
                    "name": cfg.get("name", os.path.splitext(os.path.basename(rel))[0]),
                    "description": cfg.get("description", ""),
                    "capability": _agent_capability(cfg),
                })
            except (OSError, ValueError):
                continue
    except (OSError, ValueError):
        pass
    if agents:  # only cache a successful read; retry on next request if empty
        _agents_cache = agents
    return _json({"agents": agents})


async def browser_stream_ws(request, ctx):
    """WebSocket proxy: connects to the @browser MCP server's local CDP relay
    and forwards JPEG frames + cursor events to the UI canvas.

    The @browser server writes stream_port to the registry after starting its
    relay; this handler reads that port and proxies the WebSocket connection.
    """
    try:
        import websockets
        from aiohttp import web as _web
    except ImportError:
        return _json({"error": "websockets not installed"}, status=500)

    session_id = request.match_info.get("session_id", "")
    try:
        from backend.mcp_tools.browser_registry import get_session
        entry = get_session(session_id)
    except Exception:
        entry = None
    if not entry:
        return _json({"error": "session not found"}, status=404)
    stream_port = entry.get("stream_port")
    if not stream_port:
        return _json({"error": "stream not ready — session may still be starting"},
                     status=503)

    # Upgrade to WebSocket
    ws = _web.WebSocketResponse()
    await ws.prepare(request)

    try:
        async with websockets.connect(f"ws://127.0.0.1:{stream_port}") as relay:
            async def relay_to_client():
                async for msg in relay:
                    if ws.closed:
                        break
                    await ws.send_str(msg)

            import asyncio as _asyncio
            relay_task = _asyncio.ensure_future(relay_to_client())
            try:
                async for msg in ws:
                    pass  # client is read-only (watch-only mode)
            finally:
                relay_task.cancel()
    except Exception as exc:
        logger.warning("Stream proxy error for %s: %s", session_id, exc)
    return ws


async def list_session_screenshots(request, ctx):
    """List PNG screenshot files in a session's screenshots directory.

    Returns absolute paths the media route can serve.
    Restricted to the evidence folder for security.
    """
    import sys as _sys, os as _os
    from pathlib import Path as _Path
    _app_root = _os.path.dirname(_os.path.dirname(_os.path.abspath(__file__)))
    if _app_root not in _sys.path:
        _sys.path.insert(0, _app_root)
    dir_str = request.rel_url.query.get("dir", "")
    if not dir_str:
        return _json({"files": []})
    try:
        from backend.mcp_tools.browser_registry import registry_path
        allowed_roots = [str(registry_path().parent)]
        try:
            from backend.container import get_container
            inst = get_container().config.get_active()
            if inst.evidence_path:
                allowed_roots.append(str(_Path(inst.evidence_path).expanduser()))
        except Exception:
            pass
        d = _Path(dir_str).resolve()
        allowed = any(str(d).startswith(r) for r in allowed_roots)
        if not allowed or not d.is_dir():
            return _json({"files": []})
        files = sorted(
            str(p) for p in d.iterdir()
            if p.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp")
        )
        return _json({"files": files})
    except Exception as exc:
        logger.warning("list_session_screenshots failed: %s", exc)
        return _json({"files": []})


async def serve_session_media(request, ctx):
    """Serve a local browser session media file (video or screenshot).

    Restricted to files under the browser-sessions evidence folder to prevent
    arbitrary filesystem reads. The path is passed as a query parameter.
    """
    import sys as _sys, os as _os, mimetypes as _mimetypes
    from pathlib import Path as _Path
    _app_root = _os.path.dirname(_os.path.dirname(_os.path.abspath(__file__)))
    if _app_root not in _sys.path:
        _sys.path.insert(0, _app_root)
    file_path_str = request.rel_url.query.get("path", "")
    if not file_path_str:
        return _json({"error": "path required"}, status=400)
    try:
        from backend.mcp_tools.browser_registry import registry_path
        # Allowed roots: the browser-sessions registry dir and its parent (evidence folder)
        allowed_roots = [
            str(registry_path().parent),  # app-data/.../browser-sessions/
        ]
        # Also allow the configured evidence folder path from config
        try:
            from backend.container import get_container
            c = get_container()
            inst = c.config.get_active()
            if inst.evidence_path:
                allowed_roots.append(str(_Path(inst.evidence_path).expanduser()))
        except Exception:
            pass
        file_path = _Path(file_path_str).resolve()
        # Security: file must be under one of the allowed roots
        allowed = any(
            str(file_path).startswith(root) for root in allowed_roots
        )
        if not allowed or not file_path.exists() or not file_path.is_file():
            return _json({"error": "file not found or not permitted"}, status=404)
        mime, _ = _mimetypes.guess_type(str(file_path))
        mime = mime or "application/octet-stream"
        file_size = file_path.stat().st_size

        # Support HTTP Range requests so the browser <video> element can seek.
        range_header = request.headers.get("Range", "")
        if range_header and range_header.startswith("bytes="):
            # Parse "bytes=start-end"
            parts = range_header[6:].split("-")
            start = int(parts[0]) if parts[0] else 0
            end = int(parts[1]) if len(parts) > 1 and parts[1] else file_size - 1
            end = min(end, file_size - 1)
            length = end - start + 1
            with open(file_path, "rb") as fh:
                fh.seek(start)
                data = fh.read(length)
            return web.Response(
                status=206,
                body=data,
                content_type=mime,
                headers={
                    "Content-Range": f"bytes {start}-{end}/{file_size}",
                    "Accept-Ranges": "bytes",
                    "Content-Length": str(length),
                    "Cache-Control": "no-cache",
                },
            )
        # Full file response with Accept-Ranges so the browser knows it can seek
        return web.Response(
            body=file_path.read_bytes(),
            content_type=mime,
            headers={
                "Accept-Ranges": "bytes",
                "Content-Length": str(file_size),
                "Cache-Control": "no-cache",
            },
        )
    except Exception as exc:
        return _json({"error": str(exc)}, status=500)


async def list_browser_sessions_history(request, ctx):
    """Return the last N completed browser sessions from history.jsonl.

    Written by browser_server.py when a session is closed. Each entry has
    session_id, agent, created_at, closed_at, video_path, screenshot_dir.
    Returns most-recent-first, capped at limit (default 50).
    """
    import sys as _sys, os as _os, json as _jsonlib
    _app_root = _os.path.dirname(_os.path.dirname(_os.path.abspath(__file__)))
    if _app_root not in _sys.path:
        _sys.path.insert(0, _app_root)
    try:
        from backend.mcp_tools.browser_registry import registry_path
        history_path = registry_path().parent / "history.jsonl"
        limit = int(request.rel_url.query.get("limit", "50"))
        sessions = []
        if history_path.exists():
            lines = history_path.read_text(encoding="utf-8").splitlines()
            for line in lines[-limit * 2:]:  # read extra to allow limit after parse
                line = line.strip()
                if not line:
                    continue
                try:
                    sessions.append(_jsonlib.loads(line))
                except ValueError:
                    continue
        sessions = list(reversed(sessions))[:limit]
    except Exception as _exc:
        logger.warning("list_browser_sessions_history failed: %s", _exc)
        sessions = []
    return _json({"sessions": sessions})


async def list_browser_sessions(request, ctx):
    """Return currently active browser sessions from the shared registry.

    The @browser MCP server writes session state to a registry JSON in
    ~/.kiro/crew/app-data/servicenow/browser-sessions/registry.json; this route
    reads it so the Sessions card can display and manage active sessions.
    Fail-soft: returns [] when no registry exists (no browser session has been started).
    Stale detection: sessions whose stream_port is set but not connectable are
    automatically pruned (the MCP server process died without cleaning up).
    """
    import sys as _sys, os as _os
    # Ensure the app root is importable (routes.py is at <app>/backend/routes.py)
    _app_root = _os.path.dirname(_os.path.dirname(_os.path.abspath(__file__)))
    if _app_root not in _sys.path:
        _sys.path.insert(0, _app_root)
    try:
        from backend.mcp_tools.browser_registry import list_sessions
        sessions = list_sessions()
    except Exception as _exc:
        logger.warning("list_browser_sessions failed: %s", _exc)
        sessions = []
    return _json({"sessions": sessions})


async def stop_browser_session(request, ctx):
    """Set the stop_requested flag on a browser session."""
    import sys as _sys, os as _os
    _app_root = _os.path.dirname(_os.path.dirname(_os.path.abspath(__file__)))
    if _app_root not in _sys.path:
        _sys.path.insert(0, _app_root)
    session_id = request.match_info.get("session_id", "")
    try:
        from backend.mcp_tools.browser_registry import get_session, set_stop_requested
        entry = get_session(session_id)
        if not entry:
            return _json({"ok": False, "error": "session not found"}, status=404)
        # Signal the live MCP server (if running) to close gracefully
        set_stop_requested(session_id)
        # Immediately remove from registry so the UI card clears without waiting
        # for the MCP server to clean up (handles dead/stale sessions too)
        from backend.mcp_tools.browser_registry import remove_session
        remove_session(session_id)
        return _json({"ok": True})
    except Exception as exc:
        return _json({"ok": False, "error": str(exc)}, status=500)


def register_routes(ctx=None):
    """Return the app's route table (external-app contract).

    The gateway's route_registry calls this as ``register_fn(ctx)`` — one
    positional AppContext argument — and expects a ``list[AppRoute]`` back.
    ctx is accepted (and defaulted) but not needed here; handlers reach app
    state through the container, and ``ctx`` is passed to each handler at call
    time as ``handler(request, ctx)``.
    """
    if AppRoute is None:  # pragma: no cover
        return []
    return [
        AppRoute("GET", "/instances", list_instances),
        AppRoute("GET", "/instances/status", instances_status),
        AppRoute("POST", "/instances", register_instance),
        AppRoute("POST", "/instances/test", test_connection),
        AppRoute("POST", "/instances/active", set_active),
        AppRoute("POST", "/instances/deactivate", deactivate),
        AppRoute("POST", "/instances/permissions", set_permissions),
        AppRoute("POST", "/instances/delete", delete_instance),
        AppRoute("POST", "/instances/rename", rename_instance),
        AppRoute("POST", "/instances/tester-credential", set_tester_credential),
        AppRoute("POST", "/instances/tester-credential/clear", clear_tester_credential),
        AppRoute("GET", "/instances/tester-credential", get_tester_credential),
        AppRoute("GET", "/status", status),
        AppRoute("POST", "/instances/evidence-path", set_evidence_path),
        AppRoute("GET", "/activity", activity_log),
        AppRoute("GET", "/agents", list_agents),
        AppRoute("GET", "/browser/sessions", list_browser_sessions),
        AppRoute("GET", "/browser/sessions/history", list_browser_sessions_history),
        AppRoute("GET", "/browser/sessions/media", serve_session_media),
        AppRoute("GET", "/browser/sessions/screenshots", list_session_screenshots),
        AppRoute("GET", "/browser/sessions/{session_id}/stream", browser_stream_ws),
        AppRoute("DELETE", "/browser/sessions/{session_id}", stop_browser_session),
    ]
