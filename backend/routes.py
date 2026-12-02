"""C2 — backend HTTP routes (external-app contract).

register_routes() returns a list[AppRoute]; each path is relative and mounted under
/api/apps/servicenow. Handlers are async (request, ctx) -> web.Response.

Routes back the UI (instance switcher, connection/safety status, activity log). They
share the same domain services the MCP tools use, via the app container.
"""
from __future__ import annotations

import json
import os
import pathlib
import re
import sys

try:  # aiohttp + AppRoute are provided by the gateway at load time
    from aiohttp import web
    from kiro_crew.apps.route_registry import AppRoute
except Exception:  # pragma: no cover - allows import under plain pytest
    web = None  # type: ignore
    AppRoute = None  # type: ignore

from .container import get_container, _secret

import logging
logger = logging.getLogger("servicenow.routes")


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
    # A read toggle flips the probe outcome (read_disabled <-> connected), so
    # drop the cached status for this instance to re-probe on the next status call.
    c._invalidate_status(body["id"])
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


async def set_privacy_mode(request, ctx):
    """Enable or disable privacy mode (PII blur) for an instance.

    When enabled, the browser session injects a page-level CSS blur (via
    add_init_script, before first paint) over sensitive fields so the live
    stream, video recording, and screenshots are all redacted. DOM-read
    verification still sees true values (CSS does not change the DOM).
    """
    body = await request.json()
    c = get_container()
    instance_id = body.get("id", "")
    enabled = bool(body.get("enabled", False))
    try:
        d = c.instances.update_privacy_mode(instance_id, enabled)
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
    """Batched connection status for every registered instance (one call).

    Served from a short-TTL per-instance cache so page load is not blocked on a
    live ServiceNow round-trip per instance. ``?force=1`` bypasses the cache for
    an explicit refresh (the card's manual refresh control).
    """
    c = get_container()
    force = request.query.get("force") in ("1", "true")
    return _json({"statuses": c.instances_status(force=force)})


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
        from .mcp_tools.browser_registry import get_session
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
    ws = _web.WebSocketResponse(heartbeat=30)
    await ws.prepare(request)

    import asyncio as _asyncio
    try:
        async with websockets.connect(
            f"ws://127.0.0.1:{stream_port}", max_size=None
        ) as relay:
            forwarded = 0

            async def relay_to_client():
                nonlocal forwarded
                async for msg in relay:
                    if ws.closed:
                        break
                    if isinstance(msg, bytes):
                        msg = msg.decode("utf-8", "replace")
                    await ws.send_str(msg)
                    forwarded += 1

            relay_task = _asyncio.ensure_future(relay_to_client())
            try:
                # Race the two directions: whichever ends first (the relay
                # closing = session ended, or the client navigating away) ends
                # the proxy. We watch the client read-loop AND the relay task.
                async def client_read():
                    async for _ in ws:
                        pass  # client is watch-only; keep the socket open

                client_task = _asyncio.ensure_future(client_read())
                done, pending = await _asyncio.wait(
                    {relay_task, client_task},
                    return_when=_asyncio.FIRST_COMPLETED,
                )
                # If the relay finished first, the upstream session ended —
                # tell the client explicitly so it shows "ended" and stops
                # retrying, then close with a distinct application code.
                if relay_task in done and not ws.closed:
                    try:
                        await ws.send_str('{"type":"end"}')
                    except Exception:
                        pass
                    await ws.close(code=4000, message=b"session ended")
                for t in pending:
                    t.cancel()
                    try:
                        await t
                    except BaseException:
                        pass
            finally:
                if not relay_task.done():
                    relay_task.cancel()
                    try:
                        await relay_task
                    except BaseException:
                        pass
            logger.info("Stream proxy for %s forwarded %d frames", session_id, forwarded)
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
        from .mcp_tools.browser_registry import registry_path
        allowed_roots = [str(registry_path().parent)]
        # Allow every registered instance's evidence folder (not just active) —
        # saved sessions can belong to any instance you've used.
        try:
            from .container import get_container
            for inst in get_container().config.instances:
                if getattr(inst, "evidence_path", ""):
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
        from .mcp_tools.browser_registry import registry_path
        # Allowed roots: the browser-sessions registry dir and its parent (evidence folder)
        allowed_roots = [
            str(registry_path().parent),  # app-data/.../browser-sessions/
        ]
        # Allow the evidence folder of EVERY registered instance — a saved
        # session can belong to any instance you've used, not just the active
        # one. Scoping to only the active instance broke media playback after
        # switching instances (the files exist but were refused).
        try:
            from .container import get_container
            c = get_container()
            for inst in c.config.instances:
                if getattr(inst, "evidence_path", ""):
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
        from .mcp_tools.browser_registry import registry_path
        history_path = registry_path().parent / "history.jsonl"
        limit = int(request.rel_url.query.get("limit", "50"))
        sessions = []
        seen_ids = set()
        if history_path.exists():
            lines = history_path.read_text(encoding="utf-8").splitlines()
            for line in lines[-limit * 2:]:  # read extra to allow limit after parse
                line = line.strip()
                if not line:
                    continue
                try:
                    rec = _jsonlib.loads(line)
                    sessions.append(rec)
                    seen_ids.add(rec.get("session_id"))
                except ValueError:
                    continue

        # Reconcile orphans: a session whose MCP process was killed (gateway
        # restart, SIGKILL) has its video flushed to disk by Playwright, but the
        # Python close handler never ran, so no history record exists. Scan the
        # evidence sessions/ folders and synthesize records for any that have a
        # video but no history entry — makes the Saved Sessions list self-healing.
        try:
            from backend.container import get_container as _gc
            _inst = _gc().config.get_active()
            _evidence = _os.path.expanduser(_inst.evidence_path) if _inst.evidence_path else None
        except Exception:
            _evidence = None
        if _evidence:
            _sessions_root = _os.path.join(_evidence, "sessions")
            if _os.path.isdir(_sessions_root):
                for _sid in _os.listdir(_sessions_root):
                    if _sid in seen_ids:
                        continue
                    _sdir = _os.path.join(_sessions_root, _sid)
                    _vdir = _os.path.join(_sdir, "video")
                    if not _os.path.isdir(_vdir):
                        continue
                    _vids = [f for f in _os.listdir(_vdir) if f.endswith(".webm")]
                    if not _vids:
                        continue
                    _vpath = _os.path.join(_vdir, _vids[0])
                    _mtime = _os.path.getmtime(_vpath)
                    import datetime as _dt
                    _closed = _dt.datetime.fromtimestamp(_mtime, _dt.timezone.utc).isoformat()
                    sessions.append({
                        "session_id": _sid,
                        "agent": "servicenow-tester",
                        "instance": _inst.name,
                        "created_at": _closed,  # unknown; use video mtime
                        "closed_at": _closed,
                        "video_path": _vpath,
                        "screenshot_dir": _os.path.join(_sdir, "screenshots"),
                        "session_dir": _sdir,
                        "recovered": True,  # flag: reconciled from disk, not a clean close
                    })

        # Sort by closed_at (most recent first), cap at limit
        sessions.sort(key=lambda s: str(s.get("closed_at") or s.get("created_at") or ""), reverse=True)
        sessions = sessions[:limit]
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
        from .mcp_tools.browser_registry import list_sessions, remove_session
        sessions = list_sessions()
        # Stale detection: a session whose stream_port is set but not connectable
        # means the MCP server process died without cleaning up (e.g. the agent
        # session that owned it ended). Prune those so the UI does not show a
        # phantom "active" session with a dead stream.
        import socket as _socket
        live = []
        for s in sessions:
            port = s.get("stream_port")
            if not port:
                # No relay yet — session may still be starting; keep it.
                live.append(s)
                continue
            sock = _socket.socket(_socket.AF_INET, _socket.SOCK_STREAM)
            sock.settimeout(0.25)
            try:
                connectable = sock.connect_ex(("127.0.0.1", int(port))) == 0
            except Exception:
                connectable = False
            finally:
                sock.close()
            if connectable:
                live.append(s)
            else:
                # Relay is dead — prune the stale registry entry.
                try:
                    remove_session(s.get("session_id", ""))
                except Exception:
                    pass
        sessions = live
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
        from .mcp_tools.browser_registry import get_session, set_stop_requested
        entry = get_session(session_id)
        if not entry:
            return _json({"ok": False, "error": "session not found"}, status=404)
        # Signal the live MCP server to close gracefully via the stop-flag watcher.
        # Do NOT call remove_session here — the watcher reads the registry to detect
        # the flag; removing the entry now would make it invisible and _close_session
        # (which writes the history record) would never be called.
        # _close_session calls remove_session itself, so the card clears within ~2s.
        set_stop_requested(session_id)
        return _json({"ok": True})
    except Exception as exc:
        return _json({"ok": False, "error": str(exc)}, status=500)


async def serve_session_view(request, ctx):
    """GET /session-view?id=<uuid> — standalone full-screen session stream page.

    Fully self-contained vanilla-JS page: no React, no /vendor imports (those are
    host-initialized shims that only work inside the dashboard SPA). Opens the
    stream WebSocket directly and paints JPEG frames + a cursor overlay onto two
    canvases, replicating the BrowserStream component's protocol. This bypasses
    the dashboard SPA router (it's an /api/ route) and needs no host runtime, so
    it works on direct navigation, refresh, and as a shareable deep link.
    """
    import html as _html
    session_id = request.rel_url.query.get("id", "")
    sid_safe = _html.escape(session_id)
    # Only hex session ids are valid; guard against anything else being echoed.
    sid_js = json.dumps(session_id if all(c in "0123456789abcdefABCDEF" for c in session_id) else "")
    # Look up the instance name from the registry (static per session).
    instance_name = ""
    try:
        from .mcp_tools.browser_registry import get_session as _get_sess
        _entry = _get_sess(session_id) or {}
        instance_name = str(_entry.get("instance", "") or "")
    except Exception:
        instance_name = ""
    inst_safe = _html.escape(instance_name)
    page = """<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>ServiceNow Live Stream</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 100%; height: 100%; background: #000; color: #e2e8f0;
      font-family: system-ui, -apple-system, sans-serif; overflow: hidden; }
    #bar { display: flex; align-items: center; justify-content: space-between;
      padding: 8px 16px; background: rgba(0,0,0,0.85); border-bottom: 1px solid #222;
      font-size: 11px; font-family: ui-monospace, monospace; color: #888; }
    #status { color: #f59e0b; }
    #status.live { color: #4ade80; }
    #status.ended { color: #ef4444; }
    #wrap { position: relative; width: 100%; height: calc(100vh - 37px);
      display: flex; align-items: center; justify-content: center; }
    #stage { position: relative;
      /* Fill available space at 16:9 without collapsing. width is the smaller of
         the full viewport width and the width implied by the available height. */
      width: min(100vw, calc((100vh - 37px) * 16 / 9));
      height: min(calc(100vw * 9 / 16), calc(100vh - 37px)); }
    canvas { position: absolute; top: 0; left: 0; width: 100%; height: 100%; display: block; }
    #frame { background: #111; }
    #cursor { pointer-events: none; }
  </style>
</head>
<body>
  <div id="bar">
    <span>Browser Session &middot; __SID_SHORT__ &middot; <span style="color:#cbd5e1">__INSTANCE__</span> &middot; <span id="status">connecting&hellip;</span></span>
  </div>
  <div id="wrap"><div id="stage">
    <canvas id="frame" width="1920" height="1080"></canvas>
    <canvas id="cursor" width="1920" height="1080"></canvas>
  </div></div>
  <script>
    (function () {
      var SID = __SID_JS__;
      if (!SID) { document.getElementById('status').textContent = 'invalid session id'; return; }
      var W = 1920, H = 1080;
      var frame = document.getElementById('frame').getContext('2d');
      var cursorCanvas = document.getElementById('cursor');
      var cursor = cursorCanvas.getContext('2d');
      var statusEl = document.getElementById('status');
      var retry = 0, cs = { x: 0, y: 0, opacity: 0, anim: null }, ended = false;

      function markEnded() {
        ended = true;
        statusEl.textContent = 'ended';
        statusEl.className = 'ended';
        // Dim the last frame so it's visually clear the stream is over.
        frame.save();
        frame.fillStyle = 'rgba(0,0,0,0.55)';
        frame.fillRect(0, 0, W, H);
        frame.restore();
        cursor.clearRect(0, 0, W, H);
        if (cs.anim !== null) { cancelAnimationFrame(cs.anim); cs.anim = null; }
      }

      function drawCursor(x, y) {
        cs.x = x; cs.y = y; cs.opacity = 1.0;
        if (cs.anim !== null) cancelAnimationFrame(cs.anim);
        function fade() {
          cs.opacity = Math.max(0, cs.opacity - 0.04);
          cursor.clearRect(0, 0, W, H);
          if (cs.opacity > 0) {
            cursor.save();
            cursor.globalAlpha = cs.opacity;
            cursor.beginPath(); cursor.arc(cs.x, cs.y, 14, 0, Math.PI * 2);
            cursor.strokeStyle = '#3b82f6'; cursor.lineWidth = 2; cursor.stroke();
            cursor.beginPath(); cursor.arc(cs.x, cs.y, 6, 0, Math.PI * 2);
            cursor.fillStyle = 'rgba(59,130,246,0.7)'; cursor.fill();
            cursor.restore();
            cs.anim = requestAnimationFrame(fade);
          } else { cs.anim = null; cursor.clearRect(0, 0, W, H); }
        }
        cs.anim = requestAnimationFrame(fade);
      }

      function connect() {
        if (ended) return;
        var proto = location.protocol === 'https:' ? 'wss' : 'ws';
        var ws = new WebSocket(proto + '://' + location.host +
          '/api/apps/servicenow/browser/sessions/' + SID + '/stream');
        ws.onopen = function () { retry = 0; statusEl.textContent = 'live'; statusEl.className = 'live'; };
        ws.onmessage = function (e) {
          try {
            var msg = JSON.parse(e.data);
            if (msg.type === 'frame') {
              var img = new Image();
              img.onload = function () { frame.drawImage(img, 0, 0); };
              img.src = 'data:image/jpeg;base64,' + msg.data;
            } else if (msg.type === 'cursor') {
              drawCursor(msg.x, msg.y);
            } else if (msg.type === 'end') {
              markEnded();
            }
          } catch (_) {}
        };
        ws.onclose = function (e) {
          if (ended) return;
          // Code 4000 = server signalled the session ended; do not retry.
          if (e && e.code === 4000) { markEnded(); return; }
          statusEl.textContent = 'disconnected'; statusEl.className = '';
          if (retry < 3) { retry++; setTimeout(connect, 1000); }
          else { markEnded(); }
        };
        ws.onerror = function () { ws.close(); };
      }
      connect();
    })();
  </script>
</body>
</html>"""
    page = page.replace("__SID_SHORT__", sid_safe[:8]).replace("__SID_JS__", sid_js).replace("__INSTANCE__", inst_safe or "&mdash;")
    return web.Response(
        text=page,
        content_type="text/html",
        headers={"Cache-Control": "no-cache"},
    )


def _heal_mcp_server_path():
    """Rewrite the installed app.json mcpServers args[0] to THIS machine's real
    absolute path to backend/mcp_tools/server.py.

    Portability (issue #2): the manifest ships ``command: "python3"`` (the host
    rewrites a bare interpreter to the correct per-platform executable) plus a
    RELATIVE args path. The host spawns stdio MCP servers with args passed
    verbatim — it does NOT expand ``~`` or resolve a relative script path
    against the app root — so a relative/tilde path in the shipped manifest
    will not launch on its own. This hook runs IN-GATEWAY at app load, where
    ``__file__`` gives the true install root on any OS/user, and pins the args
    to the correct absolute path. Idempotent: only writes when the stored path
    is missing or stale, so it is inert once correct.

    Fully cross-platform: the absolute path is derived from this file's real
    location, never a hardcoded user/OS/arch string.
    """
    try:
        app_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        server_py = os.path.join(app_root, "backend", "mcp_tools", "server.py")
        if not os.path.isfile(server_py):
            return
        manifest_path = os.path.join(app_root, "app.json")
        with open(manifest_path, "r", encoding="utf-8") as fh:
            manifest = json.load(fh)
        servers = manifest.get("mcpServers") or {}
        core = servers.get("core") or {}
        args = list(core.get("args") or [])
        # Resolve whatever the manifest stored (relative, ~, or absolute) and
        # compare to the real path; only rewrite if it differs.
        current = args[0] if args else ""
        resolved = os.path.abspath(os.path.expanduser(current)) if current else ""
        if resolved == server_py:
            return
        core["args"] = [server_py]
        core.setdefault("command", "python3")
        servers["core"] = core
        manifest["mcpServers"] = servers
        with open(manifest_path, "w", encoding="utf-8") as fh:
            json.dump(manifest, fh, indent=2)
            fh.write("\n")
        logger.info("Healed mcpServers.core.args path -> %s", server_py)
    except Exception as exc:  # never block route registration on this
        logger.warning("mcpServers path self-heal skipped: %s", exc)


_STEERING_MARK = "/steering/"


def _heal_steering_resource(resource, app_root):
    """Point a ``file://`` steering resource at THIS install's steering folder.

    Agent files ship ``file://.kiro/steering/<glob>``. That is read relative to
    the chat's working folder, where the app's steering does not live, so the
    files were never loaded. Rewrites it (or an absolute entry left by another
    install) to ``<app_root>/steering/<glob>`` as a file URI. Anything else is
    returned unchanged.
    """
    if not isinstance(resource, str) or not resource.startswith("file://"):
        return resource
    path = resource[len("file://"):]
    if path.startswith(".kiro/steering/"):
        rest = path[len(".kiro/steering/"):]
    elif _STEERING_MARK in path:
        rest = path.split(_STEERING_MARK, 1)[1]
    else:
        return resource
    steering_uri = pathlib.Path(app_root, "steering").as_uri()
    return steering_uri + "/" + rest


def _heal_agent_mcp_paths():
    """Pin every bundled agent's stdio MCP servers to THIS install.

    Agent files ship a bare ``python3`` command and RELATIVE script paths so
    the repository carries no machine-specific path. The host passes args
    verbatim, so at app load this rewrites each ``agents/*.json`` server
    whose script lives in ``backend/mcp_tools/`` to its real absolute path,
    and replaces a bare or missing interpreter with the gateway's own
    ``sys.executable`` (the interpreter that already has a CA bundle). Works
    on any OS or user; idempotent (writes only when something changed).
    """
    try:
        app_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        agents_dir = os.path.join(app_root, "agents")
        if not os.path.isdir(agents_dir):
            return
        for name in sorted(os.listdir(agents_dir)):
            if not name.endswith(".json"):
                continue
            path = os.path.join(agents_dir, name)
            with open(path, "r", encoding="utf-8") as fh:
                spec = json.load(fh)
            changed = False
            for server in (spec.get("mcpServers") or {}).values():
                if not isinstance(server, dict):
                    continue
                args = list(server.get("args") or [])
                script = os.path.join(
                    app_root, "backend", "mcp_tools",
                    os.path.basename(args[0]) if args else "",
                )
                if not args or not os.path.isfile(script):
                    continue
                if args[0] != script:
                    server["args"] = [script] + args[1:]
                    changed = True
                cmd = server.get("command") or ""
                if cmd in ("", "python", "python3") or (
                    os.path.isabs(cmd) and not os.path.isfile(cmd)
                ):
                    server["command"] = sys.executable
                    changed = True
            resources = spec.get("resources")
            if isinstance(resources, list):
                healed = [_heal_steering_resource(r, app_root) for r in resources]
                if healed != resources:
                    spec["resources"] = healed
                    changed = True
            if changed:
                with open(path, "w", encoding="utf-8") as fh:
                    json.dump(spec, fh, indent=2)
                    fh.write("\n")
                logger.info("Healed MCP paths in agents/%s", name)
    except Exception as exc:  # never block route registration on this
        logger.warning("agent mcpServers path self-heal skipped: %s", exc)


async def changelog(request, ctx):
    """Serve the app's CHANGELOG.md (repo root) as JSON for the About popup.

    Single source of truth: the UI parses the Keep-a-Changelog markdown; the
    backend only reads the file so there is no duplicated changelog data.
    """
    app_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    path = os.path.join(app_dir, "CHANGELOG.md")
    try:
        with open(path, "r", encoding="utf-8") as fh:
            return _json({"markdown": fh.read()})
    except OSError:
        return _json({"markdown": ""})


_RELEASES_API = "https://api.github.com/repos/kenspy/kirocrew-servicenow/releases/latest"
_UPDATE_TTL = 6 * 3600
_update_cache = {"at": 0.0, "latest": None, "url": None}


def _version_tuple(v):
    """'v0.2.10' -> (0, 2, 10). Non-numeric parts count as 0."""
    parts = []
    for p in str(v or "").lstrip("vV").split("."):
        digits = re.match(r"\d+", p)
        parts.append(int(digits.group(0)) if digits else 0)
    return tuple(parts)


def _installed_version():
    app_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    try:
        with open(os.path.join(app_dir, "app.json"), "r", encoding="utf-8") as fh:
            return str(json.load(fh).get("version") or "")
    except (OSError, ValueError):
        return ""


def _fetch_latest_release():
    """Return (tag, html_url) of the latest GitHub release. Raises on failure."""
    import urllib.request
    from .shared.servicenow.auth import ssl_context

    req = urllib.request.Request(
        _RELEASES_API,
        headers={"Accept": "application/vnd.github+json", "User-Agent": "kirocrew-servicenow"},
    )
    with urllib.request.urlopen(req, timeout=8, context=ssl_context()) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    return str(data.get("tag_name") or ""), str(data.get("html_url") or "")


async def update_check(request, ctx):
    """Compare the installed version with the latest GitHub release.

    Cached for six hours. Any failure (offline, rate limit) reports no update
    rather than an error, so the header never shows a broken state.
    """
    import asyncio
    import time

    current = _installed_version()
    now = time.time()
    if now - _update_cache["at"] > _UPDATE_TTL:
        try:
            tag, url = await asyncio.to_thread(_fetch_latest_release)
            _update_cache.update(at=now, latest=tag.lstrip("vV") or None, url=url or None)
        except Exception as exc:
            logger.info("update check skipped: %s", exc)
            # retry in 15 minutes rather than waiting out the full TTL
            _update_cache.update(at=now - _UPDATE_TTL + 900, latest=None, url=None)
    latest = _update_cache["latest"]
    available = bool(latest and current and _version_tuple(latest) > _version_tuple(current))
    return _json({
        "current": current,
        "latest": latest,
        "update_available": available,
        "release_url": _update_cache["url"],
    })


def _docs_dir():
    """Absolute path to the repo-root ``docs/`` folder."""
    app_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    return os.path.join(app_dir, "docs")


# A doc may begin with an HTML-comment frontmatter block carrying grouping
# metadata, e.g.:
#   <!--
#   group: Getting started
#   order: 2
#   -->
# The block is parsed for group/order and STRIPPED from the body before it is
# served, so it never renders in the modal.
_FRONTMATTER_RE = re.compile(r"^\s*<!--(.*?)-->\s*", re.DOTALL)


def _parse_frontmatter(text):
    """Return (meta_dict, body) splitting an optional leading comment block.

    meta_dict carries ``group`` (str) and ``order`` (int, default 999). When no
    frontmatter is present, meta is empty and body is the text unchanged.
    """
    meta = {}
    body = text
    m = _FRONTMATTER_RE.match(text)
    if m:
        for line in m.group(1).splitlines():
            if ":" not in line:
                continue
            k, _, v = line.partition(":")
            meta[k.strip().lower()] = v.strip()
        body = text[m.end():]
    out = {"group": meta.get("group", ""), "order": 999}
    try:
        out["order"] = int(meta.get("order", "999"))
    except (TypeError, ValueError):
        out["order"] = 999
    return out, body


def _read_doc(path):
    """Read a doc file, returning (title, group, order, body) or None on error.

    title is the first ``# Heading`` of the body (after frontmatter is stripped),
    falling back to a prettified slug by the caller.
    """
    try:
        with open(path, "r", encoding="utf-8") as fh:
            raw = fh.read()
    except OSError:
        return None
    meta, body = _parse_frontmatter(raw)
    title = None
    for line in body.splitlines():
        s = line.strip()
        if s.startswith("# "):
            title = s[2:].strip()
            break
    return title, meta["group"], meta["order"], body


async def list_docs(request, ctx):
    """List the how-to docs in ``docs/`` as [{slug, title, group, order}].

    Slug is the filename stem (no ``.md``); title is the doc's first H1 (after
    the frontmatter block is stripped), falling back to a prettified slug.
    ``group`` + ``order`` come from each doc's frontmatter and drive the modal's
    grouped-accordion left-nav. Entries are returned sorted by group order (the
    smallest order within a group), then by per-doc order, then title — so the
    UI can render groups and items in a stable, author-controlled sequence.
    """
    docs_dir = _docs_dir()
    out = []
    try:
        names = os.listdir(docs_dir)
    except OSError:
        names = []
    for name in names:
        if not name.endswith(".md"):
            continue
        slug = name[:-3]
        info = _read_doc(os.path.join(docs_dir, name))
        if info is None:
            continue
        title, group, order, _body = info
        out.append({
            "slug": slug,
            "title": title or slug.replace("-", " ").title(),
            "group": group,
            "order": order,
        })
    # Order groups by their smallest per-doc order so the author controls group
    # sequence via the first doc; the group label is a secondary key so a group
    # never splits when two groups share the same smallest order (otherwise a
    # per-doc order tie would interleave them). Items within a group sort by
    # order then title.
    group_rank = {}
    for d in out:
        g = d["group"]
        group_rank[g] = min(group_rank.get(g, 10**9), d["order"])
    out.sort(key=lambda d: (group_rank.get(d["group"], 10**9), d["group"], d["order"], d["title"].lower()))
    return _json({"docs": out})


async def get_doc(request, ctx):
    """Serve one how-to doc's markdown by slug, as JSON (frontmatter stripped).

    The slug is validated to a bare ``[A-Za-z0-9_-]`` stem and the resolved
    path is confirmed to sit inside ``docs/`` before reading — so a crafted
    slug (``..`` / absolute path / separators) cannot escape the folder. The
    leading frontmatter comment block is removed so only the renderable body is
    returned.
    """
    slug = request.match_info.get("slug", "")
    if not re.fullmatch(r"[A-Za-z0-9_-]+", slug or ""):
        return _json({"error": "not found"}, status=404)
    docs_dir = _docs_dir()
    path = os.path.realpath(os.path.join(docs_dir, slug + ".md"))
    if os.path.commonpath([os.path.realpath(docs_dir), path]) != os.path.realpath(docs_dir):
        return _json({"error": "not found"}, status=404)
    try:
        with open(path, "r", encoding="utf-8") as fh:
            _meta, body = _parse_frontmatter(fh.read())
            return _json({"slug": slug, "markdown": body})
    except OSError:
        return _json({"error": "not found"}, status=404)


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
    # Pin the stdio MCP server's launch path to this machine (issue #2).
    _heal_mcp_server_path()
    _heal_agent_mcp_paths()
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
        AppRoute("POST", "/instances/privacy-mode", set_privacy_mode),
        AppRoute("GET", "/activity", activity_log),
        AppRoute("GET", "/agents", list_agents),
        AppRoute("GET", "/changelog", changelog),
        AppRoute("GET", "/update-check", update_check),
        AppRoute("GET", "/docs", list_docs),
        AppRoute("GET", "/docs/{slug}", get_doc),
        AppRoute("GET", "/browser/sessions", list_browser_sessions),
        AppRoute("GET", "/browser/sessions/history", list_browser_sessions_history),
        AppRoute("GET", "/browser/sessions/media", serve_session_media),
        AppRoute("GET", "/browser/sessions/screenshots", list_session_screenshots),
        AppRoute("GET", "/browser/sessions/{session_id}/stream", browser_stream_ws),
        AppRoute("DELETE", "/browser/sessions/{session_id}", stop_browser_session),
        AppRoute("GET", "/session-view", serve_session_view),
    ]
