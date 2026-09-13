# Browser MCP Server — Design

## Status: DRAFT — awaiting approval

## Requirements reference
`specs/browser-mcp/requirements.md` — approved.

---

## 1. Component overview

```
┌─────────────────────────────────────────────────────────────────┐
│ kiro-cli agent process (servicenow-tester / servicenow-developer)│
│                                                                  │
│  Agent turn                                                      │
│    │  MCP tool calls (@browser/sn_browser_*)                    │
│    ▼                                                             │
│  browser_server.py  ──── async Playwright ────► Chromium         │
│    │   (MCP stdio)            │                  (headless or   │
│    │                          │ CDP               headed)       │
│    │                          ├── Page.startScreencast           │
│    │                          └── Page.stopScreencast            │
│    │                                                             │
│    │ session registry (shared scratch JSON)                      │
│    ▼                                                             │
│  $KIROCREW_SCRATCH/browser-sessions/registry.json               │
└──────────────────────────────┬──────────────────────────────────┘
                               │ polled / websocket
┌──────────────────────────────▼──────────────────────────────────┐
│ App routes process (routes.py)                                   │
│                                                                  │
│  GET  /browser/sessions          ── reads registry.json         │
│  WS   /browser/sessions/{id}/stream ── relays CDP frames        │
│  DELETE /browser/sessions/{id}   ── writes stop flag to registry│
└──────────────────────────────┬──────────────────────────────────┘
                               │ HTTP / WebSocket
┌──────────────────────────────▼──────────────────────────────────┐
│ App UI (React)                                                   │
│   SessionsCard.tsx  ── polls GET /browser/sessions every 5s     │
│   BrowserStream.tsx ── WebSocket + canvas renderer              │
└─────────────────────────────────────────────────────────────────┘
```

---

## 2. IPC: shared registry file (resolves Open Question 1)

The `@browser` MCP server and the app routes process are **separate OS processes**
with no shared memory. The chosen IPC mechanism is a **JSON registry file** in
`$KIROCREW_SCRATCH/browser-sessions/registry.json`.

### Registry file schema

```json
{
  "sessions": {
    "<uuid>": {
      "session_id": "<uuid>",
      "agent": "servicenow-tester",
      "created_at": "2026-09-12T18:00:00Z",
      "current_url": "https://dev401046.service-now.com/...",
      "idle_since": null,
      "status": "active",
      "stop_requested": false,
      "video_dir": "/path/to/scratch/browser-sessions/<uuid>/",
      "stream_port": null
    }
  }
}
```

- The **MCP server writes** entries on session create/update (current URL after each
  navigation) and sets `stop_requested: true` detection.
- The **routes process reads** the registry to serve `GET /browser/sessions` and to
  locate the active session for the WebSocket stream.
- The **routes process writes** `stop_requested: true` when the user clicks Stop in
  the UI; the MCP server polls the flag every 2 seconds and closes the context.
- File writes use atomic replace (`write to .tmp + rename`) to avoid partial reads.
- The registry is in `$KIROCREW_SCRATCH` (session-scoped, auto-cleaned on process
  exit). The MCP server removes its own entry on clean close.

### Why not a socket or HTTP endpoint?

A shared file avoids port allocation (no `port: auto` complexity), works across all
platforms, requires no extra server in the MCP process, and is sufficient for the
low-frequency polling pattern (5-second UI refresh, 2-second stop-flag check). A
local socket would be faster but adds process-startup ordering complexity.

---

## 3. Phase 1: `browser_server.py` — MCP server

### 3.1 File location

```
backend/mcp_tools/browser_server.py   ← new file
```

Alongside `server.py` (the `@core` MCP server). Same pattern: async Python, MCP
stdio transport, launched by kiro-cli per agent session.

### 3.2 Server lifecycle

```python
async def main():
    async with async_playwright() as pw:
        server = BrowserMCPServer(pw)
        async with stdio_server() as (read, write):
            await server.run(read, write, InitializationOptions(...))
```

`BrowserMCPServer` holds:
- `self.playwright` — the Playwright instance
- `self.browser` — one `Browser` object (lazy-launched on first session create)
- `self.sessions: dict[str, BrowserSession]` — active sessions keyed by UUID
- `self.registry_path` — path to the shared registry JSON

On process exit (SIGTERM or EOF on stdin), `asyncio` cleanup closes all open
Playwright contexts automatically via the `async_playwright()` context manager.

### 3.3 Chromium launch

```python
def _launch_args(self) -> list[str]:
    no_sandbox = (
        os.environ.get("KIROCREW_SANDBOX_ACTIVE") == "1"
        or os.environ.get("SERVICENOW_BROWSER_NO_SANDBOX") == "1"
    )
    args = ["--no-sandbox"] if no_sandbox else []
    # Disable GPU in headless to avoid GPU-process crashes in sandboxed envs
    args += ["--disable-gpu", "--disable-dev-shm-usage"]
    return args

headless = os.environ.get("SERVICENOW_BROWSER_HEADLESS", "1") != "0"
self.browser = await self.playwright.chromium.launch(
    headless=headless, args=self._launch_args()
)
```

### 3.4 Session object

```python
@dataclass
class BrowserSession:
    session_id: str
    context: BrowserContext
    page: Page
    agent: str
    created_at: datetime
    video_dir: Path
```

One `BrowserContext` per session (isolated cookies/storage). One `Page` per context
(tester sessions are single-tab). Video recording is started at context creation:

```python
context = await browser.new_context(
    record_video_dir=str(video_dir),
    viewport={"width": 1280, "height": 800},
)
page = await context.new_page()
```

### 3.5 Tool implementations

**`sn_browser_session_create`**

1. Generate `session_id = uuid4().hex`
2. Create `video_dir = SCRATCH/browser-sessions/{session_id}/`
3. `context = await browser.new_context(record_video_dir=..., viewport=...)`
4. `page = await context.new_page()`
5. Write entry to registry
6. Start idle-timeout watchdog (asyncio task, 30 min default, configurable)
7. Return `{session_id}`

**`sn_browser_navigate`**

```python
await page.goto(url, wait_until="networkidle", timeout=30_000)
current = page.url
await self._update_registry(session_id, current_url=current)
# Check for ServiceNow session expiry
if "/login.do" in current or "/logout.do" in current:
    return {"ok": False, "error": "session_expired", "redirect_url": current}
return {"ok": True, "title": await page.title(), "url": current}
```

**Frame resolution** (shared helper used by all interaction tools):

```python
async def _resolve_frame(self, page: Page, frame_selector: str | None):
    if not frame_selector:
        return page
    parts = frame_selector.split("|")
    frame = page
    for part in parts:
        frame = frame.frame_locator(part.strip())
    return frame
```

**`sn_browser_click`**

```python
frame = await self._resolve_frame(page, frame_selector)
locator = frame.locator(selector)
# Cursor overlay (R1.4.6)
if os.environ.get("SERVICENOW_BROWSER_SHOW_CURSOR", "1") != "0":
    bbox = await locator.bounding_box()
    if bbox:
        await self._animate_cursor(page, bbox["x"] + bbox["width"]/2,
                                              bbox["y"] + bbox["height"]/2)
await locator.click(timeout=10_000)
return {"ok": True}
```

**`sn_browser_fill`** — `value` is passed directly to Playwright, **never logged**:

```python
frame = await self._resolve_frame(page, frame_selector)
await frame.locator(selector).fill(value, timeout=10_000)
# Return value is NOT echoed; MCP tool response contains only ok/error
return {"ok": True}
```

**`sn_browser_fill_credential`** — credential never enters agent context:

```python
# Fetch credential internally — agent never sees the plaintext
app_port = os.environ.get("KIROCREW_APP_PORT", "9100")
url = f"http://localhost:{app_port}/api/apps/servicenow/instances/tester-credential"
async with aiohttp.ClientSession() as http:
    # Internal call uses the app's own internal secret header
    internal_secret = os.environ.get("KIROCREW_INTERNAL_SECRET", "")
    resp = await http.get(url, params={"id": instance_id},
                          headers={"X-Internal-Secret": internal_secret})
    if resp.status != 200:
        return {"ok": False, "error": f"credential fetch failed: {resp.status}"}
    data = await resp.json()
    password = data.get("tester_password", "")
    if not password:
        return {"ok": False, "error": "no tester_password stored for this instance"}

frame = await self._resolve_frame(page, frame_selector)
await frame.locator(selector).fill(password, timeout=10_000)
# password variable goes out of scope here; never appears in response
return {"ok": True}
```

The internal HTTP call uses `KIROCREW_INTERNAL_SECRET` (already injected into MCP
server env by the gateway) so the credential route accepts it as an authorized
internal caller. If the env var is unavailable, a fallback reads the credential
directly from `_secret(instance_id, "tester_password")` via the same
`browser_registry` helper path — avoiding the HTTP round-trip entirely:

```python
# Fallback: read directly from secrets.json (same process as @core)
from backend.container import _secret
password = _secret(instance_id, "tester_password")
```

The direct `_secret` read is the preferred path since the MCP server and `@core`
share the same app directory and `_STORE` path. The HTTP path is the fallback for
future isolation.

**`sn_browser_screenshot`**

```python
ts = datetime.utcnow().strftime("%Y%m%d_%H%M%S")
path = SCRATCH / f"{session_id}_{ts}.png"
await page.screenshot(path=str(path), full_page=False)
return {"ok": True, "path": str(path)}
```

**`sn_browser_session_close`**

```python
video_path = await session.page.video.path() if session.page.video else None
await session.context.close()  # finalizes video recording
self._remove_from_registry(session_id)
return {"ok": True, "video_path": str(video_path) if video_path else None}
```

### 3.6 Cursor overlay (R1.4.6)

```python
CURSOR_JS = """
(x, y) => {
  let c = document.getElementById('__sn_agent_cursor');
  if (!c) {
    c = document.createElement('div');
    c.id = '__sn_agent_cursor';
    c.style.cssText = `
      position: fixed; width: 20px; height: 20px; border-radius: 50%;
      background: rgba(59,130,246,0.6); border: 2px solid #3b82f6;
      pointer-events: none; z-index: 999999; transform: translate(-50%,-50%);
      transition: left 0.3s ease, top 0.3s ease;
      box-shadow: 0 0 0 0 rgba(59,130,246,0.4);
      animation: pulse 0.6s ease-out;
    `;
    document.body.appendChild(c);
  }
  c.style.left = x + 'px'; c.style.top = y + 'px';
}
"""

async def _animate_cursor(self, page: Page, x: float, y: float):
    await page.evaluate(CURSOR_JS, [x, y])
    await asyncio.sleep(0.35)  # let transition play
```

The cursor element is left in the DOM and repositioned on subsequent clicks
(stateful, cheaper than create/destroy per click). It is removed on
`sn_browser_session_close` via `page.evaluate("document.getElementById(...).remove()")`.

### 3.7 Frame discovery tool (resolves Open Question 2)

`sn_browser_list_frames(session_id)` returns all iframe names/IDs in the current
page — the agent uses this to discover ServiceNow's frame layout on first
navigation:

```python
frames = await page.evaluate("""
() => [...document.querySelectorAll('iframe')].map(f => ({
  name: f.name, id: f.id, src: f.src.substring(0,80)
}))
""")
return {"ok": True, "frames": frames}
```

This is the agent's starting point for building frame selectors, rather than
hardcoding `gsft_main` (which may change across ServiceNow versions).

### 3.8 MCP manifest entry (agent configs)

```json
"mcpServers": {
  "core": { ... },
  "browser": {
    "command": "python3",
    "args": ["backend/mcp_tools/browser_server.py"]
  }
}
```

`"python3"` is resolved to the bundled CA-equipped interpreter by the gateway's
`resolve_stdio_command` — same portability fix as `@core`. The `args` path
portability issue (absolute vs relative) is deferred to the pre-release portability
fix (same backlog item as `@core`).

---

## 4. Phase 2: CDP screencast stream

### 4.1 Stream architecture

The routes process cannot directly call Playwright (it's in the MCP server process).
The stream relay works as follows:

1. When the UI opens a WebSocket connection to `/browser/sessions/{id}/stream`, the
   routes process checks the registry for that session.
2. The routes process reads `stream_port` from the registry (set by the MCP server
   after starting a local CDP relay — see §4.2).
3. The routes process proxies WebSocket frames from the MCP server's local CDP relay
   to the UI client.

### 4.2 CDP relay in the MCP server

When a session is created, `browser_server.py` also starts a lightweight asyncio
WebSocket server on `localhost:<dynamic-port>` that runs the CDP screencast:

```python
async def _start_stream(self, session: BrowserSession):
    cdp = await session.page.context.new_cdp_session(session.page)
    await cdp.send("Page.startScreencast", {
        "format": "jpeg", "quality": 75,
        "maxWidth": 1280, "maxHeight": 800
    })
    async def on_frame(params):
        frame_b64 = params["data"]
        await cdp.send("Page.screencastFrameAck",
                        {"sessionId": params["sessionId"]})
        # broadcast to connected relay clients
        await session.relay.broadcast(
            json.dumps({"type": "frame", "data": frame_b64})
        )
    cdp.on("Page.screencastFrame", on_frame)
    session.cdp = cdp
```

`session.relay` is a simple asyncio WebSocket server (using `websockets` library,
already a Playwright transitive dependency). Its port is written to the registry:

```python
await self._update_registry(session_id, stream_port=relay.port)
```

### 4.3 Cursor position in stream

When `_animate_cursor` fires, the MCP server also broadcasts a cursor event to the
relay before the frame arrives:

```python
await session.relay.broadcast(
    json.dumps({"type": "cursor", "x": x, "y": y})
)
```

The UI canvas handles both message types: `frame` updates the canvas pixels, `cursor`
overlays a dot at the reported coordinates (separate canvas layer).

### 4.4 Routes additions

New routes added to `routes.py`:

```python
AppRoute("GET",  "/browser/sessions",        list_browser_sessions),
AppRoute("GET",  "/browser/sessions/{id}/stream", browser_stream_ws),  # WebSocket
AppRoute("DELETE", "/browser/sessions/{id}", stop_browser_session),
```

`list_browser_sessions` reads and returns the registry JSON.

`browser_stream_ws` upgrades the connection, reads `stream_port` from registry,
connects to the MCP server's local relay, and proxies frames bidirectionally.

`stop_browser_session` sets `stop_requested: true` in the registry (MCP server
polls and closes the context within 2 seconds).

---

## 5. Phase 2: UI components

### 5.1 `SessionsCard.tsx`

```
SessionsCard
  ├── CardHeader: "Browser Sessions" + active count badge
  ├── Empty state: "No active browser sessions"
  └── Session rows (one per active session):
        ├── Session UUID (truncated 8 chars) + agent name
        ├── Current URL (truncated)
        ├── Elapsed timer (live, updates every second)
        ├── Status dot (active=green, idle=yellow, closing=grey)
        ├── [▶ View] expand button → shows BrowserStream inline
        └── [■ Stop] button → DELETE /browser/sessions/{id}
```

State: polls `GET /browser/sessions` every 5 s via `useSndApi`. Expanded session
renders `<BrowserStream sessionId={id} />` beneath the row.

### 5.2 `BrowserStream.tsx`

```tsx
function BrowserStream({ sessionId }: { sessionId: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const cursorRef = useRef<HTMLCanvasElement>(null)  // overlay canvas

  useEffect(() => {
    const ws = new WebSocket(`/api/apps/servicenow/browser/sessions/${sessionId}/stream`)
    ws.onmessage = (e) => {
      const msg = JSON.parse(e.data)
      if (msg.type === "frame") {
        const img = new Image()
        img.onload = () => canvasRef.current?.getContext("2d")?.drawImage(img, 0, 0)
        img.src = `data:image/jpeg;base64,${msg.data}`
      } else if (msg.type === "cursor") {
        drawCursor(cursorRef.current, msg.x, msg.y)
      }
    }
    return () => ws.close()  // pause stream on collapse, session stays alive
  }, [sessionId])

  return (
    <div style={{ position: "relative", width: 1280, height: 800 }}>
      <canvas ref={canvasRef} width={1280} height={800} />
      <canvas ref={cursorRef} width={1280} height={800}
              style={{ position: "absolute", top: 0, left: 0, pointerEvents: "none" }} />
    </div>
  )
}
```

The outer canvas renders JPEG frames; the overlay canvas renders the cursor dot
(animated with `requestAnimationFrame` for smooth movement).

---

## 6. Prerequisites and provisioner

A new `requirements.txt` for the browser server (separate from the core backend):

```
# backend/mcp_tools/browser_requirements.txt
playwright==1.47.0
```

A provisioner step added to the app's install flow runs once:

```bash
python3 -m pip install playwright==1.47.0
python3 -m playwright install chromium
```

The provisioner detects if Chromium is already installed (checks
`playwright.chromium.executable_path()`) and skips if present. This is a
user-facing one-time step documented in the README.

---

## 7. Agent config changes

### `servicenow-tester.json`

- Add `"mcpServers": { "browser": { ... } }`
- Add `@browser/sn_browser_*` to `allowedTools`
- Remove `execute_bash` from `allowedTools` (no longer needed)
- Update prompt: browser-lane section replaces `playwright-cli` instructions with
  `@browser` tool calls; credential fetch path unchanged (`GET
  /instances/tester-credential` via `sn_whoami`-derived instance id), but now fed
  into `sn_browser_fill` instead of `playwright-cli fill`

### `servicenow-developer.json`

- Add `"mcpServers": { "browser": { ... } }`
- Add `@browser/sn_browser_*` to `allowedTools`
- Update prompt: browser-lane section for Flow Designer / spoke wizard steps

---

## 8. File layout (new files)

```
backend/mcp_tools/
  browser_server.py            ← Phase 1: MCP server (new)
  browser_requirements.txt     ← pip deps for browser server (new)

ui/src/features/browser-sessions/
  SessionsCard.tsx             ← Phase 2: sessions list card (new)
  BrowserStream.tsx            ← Phase 2: canvas stream component (new)

specs/browser-mcp/
  requirements.md              ← approved
  design.md                    ← this file
  tasks.md                     ← next
```

---

## 9. Open questions resolved

1. **IPC mechanism** → shared registry JSON in `$KIROCREW_SCRATCH` (§2)
2. **Frame discovery** → `sn_browser_list_frames` tool (§3.7)

---

## 10. What is NOT in this design

- noVNC / Xvfb support (Linux server deployments, future operator guide)
- User input takeover from the stream (bidirectional control)
- Multi-tab browser sessions per agent (one page per context, v1)
- ATF authoring via browser (agents use `@core/sn_run_atf_suite` for ATF)
- Playwright test recording export (Playwright's `codegen` is a separate tool)
