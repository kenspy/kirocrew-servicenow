"""
ServiceNow Browser MCP Server (@browser) — stdlib JSON-RPC over stdio.

Same wire protocol as server.py (core): line-delimited JSON-RPC 2.0.
Uses asyncio internally so Playwright's async API works correctly.

Tools:
  sn_browser_session_create       — open a Playwright BrowserContext
  sn_browser_session_close        — close it, finalize video
  sn_browser_navigate             — goto URL, detect SN session expiry
  sn_browser_current_url          — current URL + title
  sn_browser_list_frames          — enumerate iframes
  sn_browser_click                — click element (with cursor overlay)
  sn_browser_fill                 — fill plain-text input
  sn_browser_fill_credential      — fill password (server-side fetch, agent blind)
  sn_browser_select_option        — select <select> option
  sn_browser_get_text             — innerText of element
  sn_browser_evaluate             — read-only JS eval
  sn_browser_screenshot           — PNG to scratch, return path
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import sys
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

# ---------------------------------------------------------------------------
# Path bootstrap — same pattern as server.py
# ---------------------------------------------------------------------------
_APP_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if _APP_ROOT not in sys.path:
    sys.path.insert(0, _APP_ROOT)

# Kiro Crew launches app MCP servers with `python -s`, which hides the user
# site-packages where `pip install --user playwright websockets` lands. Add it
# back for this server only, so Playwright is found on any OS.
if sys.flags.no_user_site:
    import site

    _user_site = site.getusersitepackages()
    if os.path.isdir(_user_site) and _user_site not in sys.path:
        site.addsitedir(_user_site)

from backend.mcp_tools.browser_registry import (
    get_session, now_iso, remove_session,
    update_session, upsert_session,
)

logger = logging.getLogger(__name__)
logging.basicConfig(level=logging.WARNING, stream=sys.stderr,
                    format="%(asctime)s [browser-mcp] %(levelname)s %(message)s")

# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------
IDLE_TIMEOUT = int(os.environ.get("SERVICENOW_BROWSER_IDLE_TIMEOUT_SECS", "300"))
SHOW_CURSOR = os.environ.get("SERVICENOW_BROWSER_SHOW_CURSOR", "1") != "0"
HEADLESS = os.environ.get("SERVICENOW_BROWSER_HEADLESS", "1") != "0"
SCRATCH = Path(os.environ.get("KIROCREW_SCRATCH") or os.environ.get("TMPDIR") or "/tmp")
PROTOCOL_VERSION = "2025-06-18"

# ---------------------------------------------------------------------------
# Cursor overlay JS
# ---------------------------------------------------------------------------
_CURSOR_JS = """
(coords) => {
  const [x, y] = coords;
  let c = document.getElementById('__sn_agent_cursor');
  if (!c) {
    c = document.createElement('div');
    c.id = '__sn_agent_cursor';
    c.style.cssText = [
      'position:fixed','width:20px','height:20px','border-radius:50%',
      'background:rgba(59,130,246,0.6)','border:2px solid #3b82f6',
      'pointer-events:none','z-index:999999',
      'transform:translate(-50%,-50%)',
      'transition:left 0.3s ease,top 0.3s ease',
    ].join(';');
    document.body.appendChild(c);
  }
  c.style.left = x + 'px';
  c.style.top  = y + 'px';
}
"""


# Privacy mode: injected via context.add_init_script so it runs BEFORE the page's
# own scripts on every navigation — the <style> is in the DOM before first paint,
# so sensitive content is never rendered sharp (no unblurred flash in the
# stream/video/screenshots). Selector-based rules also catch dynamically-inserted
# content (async ServiceNow lists/rows) with no re-injection. CSS only — the DOM
# is unchanged, so get_text / evaluate verification still reads true values.
_PRIVACY_BLUR_JS = r"""
(() => {
  var CSS = [
    /* Password fields — always fully masked (text-security turns typed chars to bullets) */
    'input[type="password"] { -webkit-text-security: disc !important; text-security: disc !important; }',
    /* Login credential fields — username is type=text so blur it explicitly */
    '#user_name, #user_password, #user-name, #username, #login_user, #login_password,',
    'input[name="user_name"], input[name="username"], input[name="login"],',
    '.login-form input, form[id*="login"] input, form[id*="sign"] input',
    '{ filter: blur(7px) !important; }',
    /* Explicit opt-in: anything the page or the agent tags as sensitive */
    '[data-pii], .sn-pii, .privacy-blur { filter: blur(7px) !important; }',
    /* Common ServiceNow PII field names (form inputs + read-only spans) */
    '[id*="ssn" i], [id*="social_security" i], [id*="tax_id" i],',
    '[id*="phone" i], [id*="mobile" i], [id*="email" i],',
    '[id*="date_of_birth" i], [id*="dob" i], [id*="passport" i],',
    '[id*="credit_card" i], [id*="account_number" i], [id*="bank" i],',
    '[aria-label*="ssn" i], [aria-label*="phone" i], [aria-label*="email" i]',
    '{ filter: blur(7px) !important; }',
  ].join('\n');

  function inject() {
    if (document.getElementById('__sn_privacy_style')) return;
    var target = document.head || document.documentElement;
    if (!target) return;  // not ready yet — listener below will retry
    var st = document.createElement('style');
    st.id = '__sn_privacy_style';
    st.textContent = CSS;
    target.appendChild(st);
  }

  // add_init_script fires BEFORE the DOM is built (readyState='loading',
  // document.head is null). Use a DOMContentLoaded listener as the primary
  // injection point — it fires early enough that no content has painted yet.
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', inject);
  } else {
    // Already loaded (e.g. SPA re-navigation) — inject immediately.
    inject();
  }
})();
"""


# ---------------------------------------------------------------------------
# Tool schemas
# ---------------------------------------------------------------------------
def _prop(t: str, desc: str = "") -> dict:
    d: dict = {"type": t}
    if desc:
        d["description"] = desc
    return d


_LANE_PREFIX = (
    "[Playwright browser: hidden, its own login, separate from the Kiro Browser "
    "panel. Use only when steering/servicenow-browser-lanes.md says so.] "
)


TOOLS: dict[str, dict] = {
    "sn_browser_session_create": {
        "description": (
            "Open a new headless Playwright/Chromium browser session for ServiceNow automation. "
            "Returns {session_id}. "
            "It does not open or share the Kiro Browser panel. To let the user watch, "
            "point them to the Browser Sessions card on the ServiceNow app page."
        ),
        "properties": {
            "agent": _prop("string", "Agent name to record in the session registry (optional)"),
        },
        "required": [],
    },
    "sn_browser_session_close": {
        "description": "Close a session and finalize the video recording.",
        "properties": {"session_id": _prop("string")},
        "required": ["session_id"],
    },
    "sn_browser_navigate": {
        "description": (
            "Navigate to url. Returns {ok, title, url}. "
            "Returns {ok:false, error:'session_expired'} on SN logout redirect."
        ),
        "properties": {
            "session_id": _prop("string"),
            "url": _prop("string"),
        },
        "required": ["session_id", "url"],
    },
    "sn_browser_current_url": {
        "description": "Return the current page URL and title.",
        "properties": {"session_id": _prop("string")},
        "required": ["session_id"],
    },
    "sn_browser_list_frames": {
        "description": "List all iframes on the current page (name, id, src prefix).",
        "properties": {"session_id": _prop("string")},
        "required": ["session_id"],
    },
    "sn_browser_click": {
        "description": (
            "Click an element by CSS selector. "
            "Pass frame_selector (e.g. \"iframe[name='gsft_main']\") to target inside an iframe."
        ),
        "properties": {
            "session_id": _prop("string"),
            "selector": _prop("string"),
            "frame_selector": _prop("string", "CSS selector of containing iframe (optional)"),
        },
        "required": ["session_id", "selector"],
    },
    "sn_browser_fill": {
        "description": (
            "Fill a plain-text input. "
            "Do NOT use for passwords — use sn_browser_fill_credential for credentials."
        ),
        "properties": {
            "session_id": _prop("string"),
            "selector": _prop("string"),
            "value": _prop("string"),
            "frame_selector": _prop("string", "optional iframe selector"),
        },
        "required": ["session_id", "selector", "value"],
    },
    "sn_browser_fill_credential": {
        "description": (
            "Fill a password field using the stored tester credential for the given "
            "instance_id. The plaintext is fetched server-side; the agent never sees it."
        ),
        "properties": {
            "session_id": _prop("string"),
            "selector": _prop("string"),
            "instance_id": _prop("string", "instance UUID from sn_whoami"),
            "frame_selector": _prop("string", "optional iframe selector"),
        },
        "required": ["session_id", "selector", "instance_id"],
    },
    "sn_browser_fill_tester_credential": {
        "description": (
            "Fill BOTH username and password login fields in one call, using the stored "
            "tester_username and tester_password for the instance. Neither value is ever "
            "returned to the agent. Use this for the ServiceNow login form instead of "
            "sn_browser_fill + sn_browser_fill_credential separately."
        ),
        "properties": {
            "session_id": _prop("string"),
            "username_selector": _prop("string", "CSS selector for the username field"),
            "password_selector": _prop("string", "CSS selector for the password field"),
            "instance_id": _prop("string", "instance UUID from sn_whoami"),
            "frame_selector": _prop("string", "optional iframe selector"),
        },
        "required": ["session_id", "username_selector", "password_selector", "instance_id"],
    },
    "sn_browser_select_option": {
        "description": "Select a <select> option by value or label.",
        "properties": {
            "session_id": _prop("string"),
            "selector": _prop("string"),
            "value": _prop("string"),
            "frame_selector": _prop("string", "optional"),
        },
        "required": ["session_id", "selector", "value"],
    },
    "sn_browser_get_text": {
        "description": "Return the innerText of the first matching element.",
        "properties": {
            "session_id": _prop("string"),
            "selector": _prop("string"),
            "frame_selector": _prop("string", "optional"),
        },
        "required": ["session_id", "selector"],
    },
    "sn_browser_evaluate": {
        "description": (
            "Evaluate a read-only JavaScript expression and return the result. "
            "Use for reads only, not mutations."
        ),
        "properties": {
            "session_id": _prop("string"),
            "expression": _prop("string"),
            "frame_selector": _prop("string", "optional"),
        },
        "required": ["session_id", "expression"],
    },
    "sn_browser_screenshot": {
        "description": "Capture a PNG screenshot. Returns {ok, path}.",
        "properties": {"session_id": _prop("string")},
        "required": ["session_id"],
    },
}


def _tools_list_payload() -> dict:
    tools = []
    for name, spec in TOOLS.items():
        schema: dict = {"type": "object", "properties": spec["properties"]}
        if spec["required"]:
            schema["required"] = spec["required"]
        tools.append({"name": name, "description": _LANE_PREFIX + spec["description"],
                       "inputSchema": schema})
    return {"tools": tools}


# ---------------------------------------------------------------------------
# Session
# ---------------------------------------------------------------------------
@dataclass
class BrowserSession:
    session_id: str
    context: object
    page: object
    agent: str
    created_at: str
    video_dir: Path
    instance: str = "unknown"
    session_dir: Path = field(default_factory=lambda: SCRATCH)  # {evidence}/sessions/{sid}
    _screenshot_dir: Path = field(default_factory=lambda: SCRATCH, repr=False)
    _last_activity: float = field(default_factory=time.time, repr=False)
    _watchdog_task: object = field(default=None, repr=False)
    _relay_server: object = field(default=None, repr=False)   # websockets server
    _relay_clients: set = field(default_factory=set, repr=False)
    _last_frame: object = field(default=None, repr=False)     # last frame JSON, replayed to new clients
    _cdp: object = field(default=None, repr=False)            # CDP session


# ---------------------------------------------------------------------------
# Server state (module-level, one per process)
# ---------------------------------------------------------------------------
_pw = None
_browser = None
_sessions: dict[str, BrowserSession] = {}


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def _launch_args() -> list[str]:
    no_sandbox = (
        os.environ.get("KIROCREW_SANDBOX_ACTIVE") == "1"
        or os.environ.get("SERVICENOW_BROWSER_NO_SANDBOX") == "1"
    )
    args = ["--disable-gpu", "--disable-dev-shm-usage"]
    if no_sandbox:
        args.insert(0, "--no-sandbox")
    return args


async def _ensure_browser() -> None:
    global _browser
    if _browser is None:
        _browser = await _pw.chromium.launch(headless=HEADLESS, args=_launch_args())


async def _resolve_frame(page, frame_selector: str | None):
    if not frame_selector:
        return page
    frame = page
    for part in [p.strip() for p in frame_selector.split("|") if p.strip()]:
        frame = frame.frame_locator(part)
    return frame


async def _animate_cursor(page, x: float, y: float, session_id: str | None = None) -> None:
    if not SHOW_CURSOR:
        return
    # Broadcast cursor position to relay before animating
    if session_id:
        sess = _sessions.get(session_id)
        if sess and sess._relay_clients:
            import json as _json
            await _broadcast_to_relay(sess, _json.dumps({"type": "cursor", "x": x, "y": y}))
    try:
        await page.evaluate(_CURSOR_JS, [x, y])
        await asyncio.sleep(0.35)
    except Exception:
        pass


def _touch(session_id: str) -> None:
    sess = _sessions.get(session_id)
    if sess:
        sess._last_activity = time.time()


async def _idle_watchdog(session_id: str) -> None:
    while session_id in _sessions:
        await asyncio.sleep(30)
        sess = _sessions.get(session_id)
        if not sess:
            break
        if time.time() - sess._last_activity >= IDLE_TIMEOUT:
            logger.warning("Session %s idle — auto-closing", session_id)
            await _close_session(session_id)
            break


async def _stop_flag_watcher(session_id: str) -> None:
    while session_id in _sessions:
        await asyncio.sleep(2)
        entry = get_session(session_id)
        if entry and entry.get("stop_requested"):
            logger.info("Stop flag — closing session %s", session_id)
            await _close_session(session_id)
            break


async def _close_session(session_id: str) -> str | None:
    sess = _sessions.pop(session_id, None)
    if not sess:
        return None
    if sess._watchdog_task:
        sess._watchdog_task.cancel()
    # Stop CDP screencast and relay
    try:
        if sess._cdp:
            await sess._cdp.send("Page.stopScreencast")
    except Exception:
        pass
    if sess._relay_server:
        sess._relay_server.close()
        try:
            await sess._relay_server.wait_closed()
        except Exception:
            pass
    video_path = None
    # Remove from registry IMMEDIATELY so the Sessions card clears right away.
    # Do this before context.close() because video finalization can take time.
    remove_session(session_id)
    try:
        if sess.page.video:
            video_path = await sess.page.video.path()
        await sess.context.close()
    except Exception as exc:
        logger.warning("Close error %s: %s", session_id, exc)
    # Reindex video for browser seeking (lossless ffmpeg -c copy)
    if video_path:
        loop = asyncio.get_event_loop()
        video_path_str = await loop.run_in_executor(
            None, lambda: str(_reindex_video(Path(video_path)))
        )
        video_path = video_path_str
    # Persist completed session to history for the Saved Sessions card
    _append_history({
        "session_id": session_id,
        "agent": sess.agent,
        "instance": sess.instance,
        "created_at": sess.created_at,
        "closed_at": now_iso(),
        "video_path": str(video_path) if video_path else None,
        "screenshot_dir": str(sess._screenshot_dir),
        "session_dir": str(sess.session_dir),
    })
    return video_path


def _history_path() -> Path:
    """Persistent history file — same directory as the session registry."""
    from backend.mcp_tools.browser_registry import registry_path
    return registry_path().parent / "history.jsonl"


def _find_playwright_ffmpeg() -> str | None:
    """Locate Playwright's bundled ffmpeg binary (cross-platform).

    Playwright downloads ffmpeg alongside Chromium into the ms-playwright cache.
    Returns the absolute path to the ffmpeg executable, or None if not found.
    """
    import sys as _sys, shutil as _shutil
    cache = Path.home() / "Library" / "Caches" / "ms-playwright"  # macOS
    if _sys.platform == "win32":
        cache = Path.home() / "AppData" / "Local" / "ms-playwright"
    elif _sys.platform.startswith("linux"):
        cache = Path.home() / ".cache" / "ms-playwright"

    # Platform-specific binary names
    suffixes = {
        "darwin": ["ffmpeg-mac", "ffmpeg-mac-arm64", "ffmpeg"],
        "win32": ["ffmpeg.exe"],
    }
    names = suffixes.get(_sys.platform, ["ffmpeg"])

    if cache.exists():
        # Find the highest versioned ffmpeg directory
        ffmpeg_dirs = sorted(
            [d for d in cache.iterdir() if d.name.startswith("ffmpeg-")],
            reverse=True,
        )
        for d in ffmpeg_dirs:
            for name in names:
                candidate = d / name
                if candidate.exists() and os.access(candidate, os.X_OK):
                    return str(candidate)

    # Fallback to system ffmpeg
    return _shutil.which("ffmpeg")


def _reindex_video(raw_path: Path) -> Path:
    """Rewrite a WebM file with a proper seek index using ffmpeg -c copy.

    This makes the file fully seekable in browser <video> elements without
    re-encoding (lossless, fast). Returns the path of the reindexed file.
    If ffmpeg is unavailable or fails, returns raw_path unchanged.
    """
    import subprocess as _subprocess
    ffmpeg = _find_playwright_ffmpeg()
    if not ffmpeg:
        logger.warning("ffmpeg not found — video will not be seekable")
        return raw_path
    out_path = raw_path.with_name(raw_path.stem + "_seekable" + raw_path.suffix)
    try:
        result = _subprocess.run(
            [ffmpeg, "-y", "-i", str(raw_path), "-c", "copy", str(out_path)],
            capture_output=True, timeout=120,
        )
        if result.returncode == 0 and out_path.exists() and out_path.stat().st_size > 0:
            raw_path.unlink(missing_ok=True)  # remove the non-seekable original
            out_path.rename(raw_path)          # rename seekable to original name
            logger.info("Reindexed video for seeking: %s", raw_path)
        else:
            logger.warning("ffmpeg reindex failed (rc=%d): %s",
                           result.returncode, result.stderr.decode()[:200])
            if out_path.exists():
                out_path.unlink(missing_ok=True)
    except Exception as exc:
        logger.warning("ffmpeg reindex error: %s", exc)
    return raw_path


def _append_history(entry: dict) -> None:
    """Append a completed-session record to history.jsonl."""
    import json as _json2
    p = _history_path()
    p.parent.mkdir(parents=True, exist_ok=True)
    try:
        with open(p, "a", encoding="utf-8") as fh:
            fh.write(_json2.dumps(entry) + "\n")
    except Exception as exc:
        logger.warning("Failed to write session history: %s", exc)


async def _broadcast_to_relay(sess: BrowserSession, message: str) -> None:
    """Broadcast a JSON message to all connected relay WebSocket clients."""
    if not sess._relay_clients:
        return
    dead = set()
    for ws in list(sess._relay_clients):
        try:
            await ws.send(message)
        except Exception:
            dead.add(ws)
    sess._relay_clients -= dead


async def _start_stream_relay(sess: BrowserSession) -> None:
    """Start CDP Page.startScreencast and a local WebSocket relay server.

    The routes process connects to this relay to proxy frames to the UI canvas.
    Frame messages: {"type":"frame","data":"<base64-jpeg>"}
    Cursor messages: {"type":"cursor","x":N,"y":N}
    """
    try:
        import websockets
    except ImportError:
        logger.warning("websockets not installed — stream relay disabled")
        return

    import json as _json

    async def relay_handler(websocket):
        sess._relay_clients.add(websocket)
        try:
            # Replay the most recent frame so a late-joining client sees the
            # current screen immediately, instead of waiting for the next
            # visual change (a static page emits no new screencast frames).
            if sess._last_frame is not None:
                try:
                    await websocket.send(sess._last_frame)
                except Exception:
                    pass
            await websocket.wait_closed()
        finally:
            sess._relay_clients.discard(websocket)

    # Bind to localhost on a dynamic port
    server = await websockets.serve(relay_handler, "127.0.0.1", 0)
    sess._relay_server = server
    port = server.sockets[0].getsockname()[1]
    update_session(sess.session_id, stream_port=port)
    logger.info("Stream relay for session %s on port %d", sess.session_id, port)

    # Start CDP screencast
    cdp = await sess.context.new_cdp_session(sess.page)
    sess._cdp = cdp

    async def on_frame(params):
        try:
            await cdp.send("Page.screencastFrameAck",
                           {"sessionId": params["sessionId"]})
            msg = _json.dumps({"type": "frame", "data": params["data"]})
            sess._last_frame = msg  # cache for late-joining clients
            await _broadcast_to_relay(sess, msg)
        except Exception:
            pass

    cdp.on("Page.screencastFrame", on_frame)
    await cdp.send("Page.startScreencast", {
        "format": "jpeg", "quality": 90,
        "maxWidth": 1920, "maxHeight": 1080,
    })


# ---------------------------------------------------------------------------
# Tool implementations
# ---------------------------------------------------------------------------
async def _session_create(agent_name: str = "") -> dict:
    if _sessions:
        sid = next(iter(_sessions))
        return {"ok": True, "session_id": sid, "reused": True}
    await _ensure_browser()
    sid = uuid4().hex

    # Resolve evidence folder: instance config > $KIROCREW_SCRATCH
    evidence_base: Path | None = None
    instance_name = "unknown"
    privacy_mode = False
    try:
        from backend.container import _load_config as _lc
        cfg = _lc()
        inst = cfg.get_active()
        instance_name = inst.name
        privacy_mode = bool(getattr(inst, "privacy_mode", False))
        logger.info("Session create: instance=%s privacy_mode=%s", instance_name, privacy_mode)
        if inst.evidence_path:
            evidence_base = Path(inst.evidence_path).expanduser()
    except Exception as _e:
        logger.warning("Session create: config load failed (%s), privacy_mode=False", _e)
    if evidence_base is None:
        evidence_base = SCRATCH

    # Per-session folder: {evidence}/sessions/{session_id}/{video,screenshots}
    # so cleanup (cron or manual) is a single rmtree of the session folder.
    session_dir = evidence_base / "sessions" / sid
    video_dir = session_dir / "video"
    screenshot_dir = session_dir / "screenshots"
    video_dir.mkdir(parents=True, exist_ok=True)
    screenshot_dir.mkdir(parents=True, exist_ok=True)

    context = await _browser.new_context(
        record_video_dir=str(video_dir),
        record_video_size={"width": 1920, "height": 1080},
        viewport={"width": 1920, "height": 1080},
    )
    # Privacy mode: inject a CSS blur BEFORE first paint (add_init_script runs
    # before the page's own scripts on every navigation), so PII is never shown
    # unblurred in the stream/video/screenshots. DOM reads are unaffected — CSS
    # does not change the DOM, so get_text / evaluate still see true values.
    if privacy_mode:
        await context.add_init_script(_PRIVACY_BLUR_JS.strip())
    page = await context.new_page()
    sess = BrowserSession(
        session_id=sid, context=context, page=page,
        agent=agent_name or os.environ.get("KIROCREW_AGENT_NAME", "unknown"),
        created_at=now_iso(), video_dir=video_dir,
        session_dir=session_dir,
        _screenshot_dir=screenshot_dir,
        instance=instance_name,
    )
    _sessions[sid] = sess
    upsert_session({
        "session_id": sid, "agent": sess.agent, "instance": sess.instance,
        "created_at": sess.created_at, "current_url": "",
        "status": "active", "stop_requested": False,
        "video_dir": str(video_dir), "stream_port": None,
    })
    loop = asyncio.get_event_loop()
    t = loop.create_task(_idle_watchdog(sid))
    sess._watchdog_task = t
    loop.create_task(_stop_flag_watcher(sid))
    loop.create_task(_start_stream_relay(sess))
    return {"ok": True, "session_id": sid}


async def _navigate(sess: BrowserSession, url: str) -> dict:
    try:
        await sess.page.goto(url, wait_until="networkidle", timeout=30_000)
    except Exception:
        pass  # partial load is fine
    current = sess.page.url
    title = await sess.page.title()
    update_session(sess.session_id, current_url=current)
    if "/login.do" in current or "/logout.do" in current:
        return {"ok": False, "error": "session_expired", "redirect_url": current}
    return {"ok": True, "title": title, "url": current}


async def _list_frames(sess: BrowserSession) -> dict:
    frames = await sess.page.evaluate(
        "() => [...document.querySelectorAll('iframe')].map(f => "
        "({name: f.name||null, id: f.id||null, src: (f.src||'').substring(0,120)}))"
    )
    return {"ok": True, "frames": frames}


async def _click(sess: BrowserSession, selector: str,
                 frame_selector: str | None) -> dict:
    try:
        frame = await _resolve_frame(sess.page, frame_selector)
        loc = frame.locator(selector).first
        if SHOW_CURSOR:
            bb = await loc.bounding_box(timeout=10_000)
            if bb:
                await _animate_cursor(sess.page,
                                      bb["x"] + bb["width"] / 2,
                                      bb["y"] + bb["height"] / 2,
                                      sess.session_id)
        await loc.click(timeout=10_000)
        return {"ok": True}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


async def _fill(sess: BrowserSession, selector: str, value: str,
                frame_selector: str | None) -> dict:
    try:
        frame = await _resolve_frame(sess.page, frame_selector)
        await frame.locator(selector).first.fill(value, timeout=10_000)
        return {"ok": True}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


async def _fill_credential(sess: BrowserSession, selector: str,
                            instance_id: str,
                            frame_selector: str | None) -> dict:
    """Fill a single credential field (password only) server-side."""
    try:
        from backend.container import _secret
        password = _secret(instance_id, "tester_password")
    except Exception as exc:
        return {"ok": False, "error": f"credential lookup failed: {exc}"}
    if not password:
        return {"ok": False, "error": "no tester_password stored for this instance"}
    try:
        frame = await _resolve_frame(sess.page, frame_selector)
        await frame.locator(selector).first.fill(password, timeout=10_000)
        return {"ok": True}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}
    finally:
        del password


async def _fill_tester_credential(sess: BrowserSession, username_selector: str,
                                   password_selector: str, instance_id: str,
                                   frame_selector: str | None) -> dict:
    """Fill BOTH username and password fields server-side in one call.

    Neither value is ever passed to or returned by the agent — both are fetched
    from secrets.json and filled directly into the page. The agent only needs
    to know the CSS selectors and the instance_id from sn_whoami.
    """
    try:
        from backend.container import _secret
        username = _secret(instance_id, "tester_username")
        password = _secret(instance_id, "tester_password")
    except Exception as exc:
        return {"ok": False, "error": f"credential lookup failed: {exc}"}
    if not username:
        return {"ok": False, "error": "no tester_username stored for this instance"}
    if not password:
        return {"ok": False, "error": "no tester_password stored for this instance"}
    try:
        frame = await _resolve_frame(sess.page, frame_selector)
        await frame.locator(username_selector).first.fill(username, timeout=10_000)
        await frame.locator(password_selector).first.fill(password, timeout=10_000)
        return {"ok": True}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}
    finally:
        del username, password


async def _select_option(sess: BrowserSession, selector: str, value: str,
                          frame_selector: str | None) -> dict:
    try:
        frame = await _resolve_frame(sess.page, frame_selector)
        await frame.locator(selector).first.select_option(value, timeout=10_000)
        return {"ok": True}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


async def _get_text(sess: BrowserSession, selector: str,
                    frame_selector: str | None) -> dict:
    try:
        frame = await _resolve_frame(sess.page, frame_selector)
        text = await frame.locator(selector).first.inner_text(timeout=10_000)
        return {"ok": True, "text": text}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


async def _evaluate(sess: BrowserSession, expression: str,
                     frame_selector: str | None) -> dict:
    try:
        if frame_selector:
            target = None
            for f in sess.page.frames:
                if frame_selector in (f.name or "") or frame_selector in (f.url or ""):
                    target = f
                    break
            target = target or sess.page
        else:
            target = sess.page
        result = await target.evaluate(expression)
        return {"ok": True, "result": result}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


async def _screenshot(sess: BrowserSession) -> dict:
    try:
        ts = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
        path = sess._screenshot_dir / f"{sess.session_id}_{ts}.png"
        await sess.page.screenshot(path=str(path), full_page=False)
        return {"ok": True, "path": str(path)}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


# ---------------------------------------------------------------------------
# Dispatch
# ---------------------------------------------------------------------------
async def dispatch(name: str, args: dict) -> dict:
    if name == "sn_browser_session_create":
        return await _session_create(args.get("agent", ""))
    sid = args.get("session_id", "")
    sess = _sessions.get(sid)
    if sess is None:
        return {"ok": False, "error": f"session not found: {sid}"}
    _touch(sid)
    if name == "sn_browser_session_close":
        vp = await _close_session(sid)
        return {"ok": True, "video_path": vp}
    if name == "sn_browser_navigate":
        return await _navigate(sess, args["url"])
    if name == "sn_browser_current_url":
        return {"ok": True, "url": sess.page.url, "title": await sess.page.title()}
    if name == "sn_browser_list_frames":
        return await _list_frames(sess)
    if name == "sn_browser_click":
        return await _click(sess, args["selector"], args.get("frame_selector"))
    if name == "sn_browser_fill":
        return await _fill(sess, args["selector"], args["value"],
                           args.get("frame_selector"))
    if name == "sn_browser_fill_credential":
        return await _fill_credential(sess, args["selector"], args["instance_id"],
                                      args.get("frame_selector"))
    if name == "sn_browser_fill_tester_credential":
        return await _fill_tester_credential(
            sess, args["username_selector"], args["password_selector"],
            args["instance_id"], args.get("frame_selector"))
    if name == "sn_browser_select_option":
        return await _select_option(sess, args["selector"], args["value"],
                                    args.get("frame_selector"))
    if name == "sn_browser_get_text":
        return await _get_text(sess, args["selector"], args.get("frame_selector"))
    if name == "sn_browser_evaluate":
        return await _evaluate(sess, args["expression"], args.get("frame_selector"))
    if name == "sn_browser_screenshot":
        return await _screenshot(sess)
    return {"ok": False, "error": f"unknown tool: {name}"}


# ---------------------------------------------------------------------------
# JSON-RPC helpers (same pattern as server.py)
# ---------------------------------------------------------------------------
def _result(id_, payload: dict) -> dict:
    return {"jsonrpc": "2.0", "id": id_, "result": payload}


def _error(id_, code: int, message: str) -> dict:
    return {"jsonrpc": "2.0", "id": id_, "error": {"code": code, "message": message}}


async def handle(request: dict) -> dict | None:
    method = request.get("method")
    id_ = request.get("id")
    if method == "initialize":
        return _result(id_, {
            "protocolVersion": PROTOCOL_VERSION,
            "capabilities": {"tools": {}},
            "serverInfo": {"name": "browser", "version": "0.1.0"},
        })
    if method == "notifications/initialized":
        return None
    if method == "tools/list":
        return _result(id_, _tools_list_payload())
    if method == "tools/call":
        params = request.get("params", {})
        name = params.get("name")
        args = params.get("arguments", {})
        if name not in TOOLS:
            return _error(id_, -32601, f"unknown tool '{name}'")
        try:
            out = await dispatch(name, args)
            return _result(id_, {
                "content": [{"type": "text", "text": json.dumps(out, default=str)}],
                "isError": False,
            })
        except Exception as exc:
            return _result(id_, {
                "content": [{"type": "text", "text": f"{type(exc).__name__}: {exc}"}],
                "isError": True,
            })
    return _error(id_, -32601, f"unknown method '{method}'")


# ---------------------------------------------------------------------------
# Async main loop
# ---------------------------------------------------------------------------
async def _main_loop() -> None:
    global _pw
    from playwright.async_api import async_playwright
    async with async_playwright() as pw:
        _pw = pw
        loop = asyncio.get_event_loop()
        reader = asyncio.StreamReader()
        proto = asyncio.StreamReaderProtocol(reader)
        await loop.connect_read_pipe(lambda: proto, sys.stdin)
        while True:
            try:
                line = await reader.readline()
            except Exception:
                break
            if not line:
                break
            line = line.strip()
            if not line:
                continue
            try:
                req = json.loads(line)
            except json.JSONDecodeError:
                continue
            resp = await handle(req)
            if resp is not None:
                sys.stdout.write(json.dumps(resp) + "\n")
                sys.stdout.flush()


def main() -> None:  # pragma: no cover
    asyncio.run(_main_loop())


if __name__ == "__main__":  # pragma: no cover
    main()
