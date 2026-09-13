# Browser MCP Server — Tasks

## Status: READY FOR IMPLEMENTATION

Build environment notes:
- Backend: Python 3.12 (bundled interpreter), pytest under `$KIROCREW_SCRATCH/snvenv`
- UI: esbuild (`npx esbuild src/App.tsx --bundle --format=esm --jsx=automatic
  --external:react --external:react-dom --external:react/jsx-runtime
  --external:@kirocrew/app-sdk --external:lucide-react --outfile=dist/index.mjs`)
- Sync: `cp` source → installed copy after every backend or UI change; gateway
  restart required for MCP config changes; UI changes need page reload only.
- Tests run from `apps-src/servicenow/` with the scratch venv.

---

## Phase 1 — `@browser` MCP Server

### T0 — Prerequisites

- [x] **T0.1** Add `playwright==1.47.0` to
  `backend/mcp_tools/browser_requirements.txt` (new file).
- [x] **T0.2** Verify `playwright` package is installable in the scratch venv:
  `$VENV/bin/pip install playwright==1.47.0 && playwright install chromium`.
  Confirm `chromium` binary path is printed.
- [x] **T0.3** Confirm `KIROCREW_SANDBOX_ACTIVE` env var is set in this shell
  environment; record the value for the `--no-sandbox` detection test.

### T1 — Registry helper

- [x] **T1.1** Create `backend/mcp_tools/browser_registry.py` with:
  - `registry_path() → Path` — returns
    `Path(os.environ["KIROCREW_SCRATCH"]) / "browser-sessions" / "registry.json"`
  - `read_registry() → dict` — reads and returns parsed JSON; returns `{}` on
    missing file.
  - `write_registry(data: dict)` — atomic write (write `.tmp` + `os.replace`).
  - `upsert_session(entry: dict)` — read → merge entry under `entry["session_id"]`
    → write.
  - `remove_session(session_id: str)` — read → pop key → write.
  - `set_stop_requested(session_id: str)` — read → set `stop_requested: True` →
    write.
- [x] **T1.2** Unit-test `browser_registry.py`:
  - Upsert creates entry; second upsert updates it.
  - Remove deletes key, leaves others.
  - Atomic write: concurrent reads never see partial JSON.

### T2 — MCP server skeleton

- [x] **T2.1** Create `backend/mcp_tools/browser_server.py` with:
  - `BrowserMCPServer` class holding `playwright`, `browser`, `sessions` dict,
    `registry_path`.
  - `_launch_args()` — returns `["--no-sandbox", "--disable-gpu",
    "--disable-dev-shm-usage"]` when `KIROCREW_SANDBOX_ACTIVE=1` or
    `SERVICENOW_BROWSER_NO_SANDBOX=1`; otherwise `["--disable-gpu",
    "--disable-dev-shm-usage"]`.
  - `main()` — `async_playwright` context, `stdio_server`, MCP init.
  - `tools/list` responds with the full tool schema (all Phase 1 tools, real
    JSON-Schema `properties`/`required` — same pattern as `server.py`).
- [x] **T2.2** Smoke test: `python3 backend/mcp_tools/browser_server.py` starts
  without error; `tools/list` JSON-RPC call returns the tool list.

### T3 — Session lifecycle tools

- [x] **T3.1** Implement `sn_browser_session_create`:
  - Generate UUID, create `video_dir` in scratch, `new_context` with video
    recording and `viewport={width:1280, height:800}`, `new_page`.
  - Write session entry to registry (`status: "active"`, `stream_port: null`).
  - Start idle-timeout watchdog (asyncio task; default 30 min from
    `SERVICENOW_BROWSER_IDLE_TIMEOUT_SECS`; resets on each tool call).
  - Returns `{session_id}`.
  - If a session already exists, return existing `session_id` (idempotent).
- [x] **T3.2** Implement `sn_browser_session_close`:
  - Stop CDP screencast if running.
  - Close context (finalizes video).
  - Retrieve video path via `page.video.path()`.
  - Remove session from registry.
  - Returns `{ok: true, video_path: str | null}`.
- [x] **T3.3** Implement stop-flag polling: asyncio background task checks
  `registry.stop_requested` every 2 s; calls `sn_browser_session_close` if set.
- [ ] **T3.4** Test session lifecycle:
  - Create → registry has entry.
  - Close → registry entry removed, video file exists.
  - Stop flag → context closes within 4 s.

### T4 — Navigation tool

- [x] **T4.1** Implement `sn_browser_navigate(session_id, url)`:
  - `page.goto(url, wait_until="networkidle", timeout=30_000)`.
  - Update `current_url` in registry.
  - Detect ServiceNow session expiry: if result URL contains `/login.do` or
    `/logout.do` → return `{ok: false, error: "session_expired", redirect_url}`.
  - Returns `{ok: true, title, url}`.
- [x] **T4.2** Implement `sn_browser_current_url(session_id)` → `{url, title}`.
- [ ] **T4.3** Test navigate to `https://example.com` (public, no auth); confirm
  `{ok: true, title: "Example Domain"}`.

### T5 — Frame resolution helper

- [x] **T5.1** Implement `_resolve_frame(page, frame_selector: str | None)`:
  - If `None` → return `page`.
  - Split on `|`, chain `frame_locator()` calls.
  - Returns the innermost `FrameLocator`.
- [x] **T5.2** Implement `sn_browser_list_frames(session_id)`:
  - `page.evaluate(...)` returns list of `{name, id, src}` for all iframes.
  - Returns `{ok: true, frames: [...]}`.
- [ ] **T5.3** Test `_resolve_frame` with a single selector, a chained selector,
  and `None`.

### T6 — Interaction tools

- [x] **T6.1** Implement `sn_browser_click(session_id, selector, frame_selector?)`:
  - Resolve frame.
  - If `SERVICENOW_BROWSER_SHOW_CURSOR != "0"`: call `_animate_cursor(page, x, y)`
    using `locator.bounding_box()`.
  - `locator.click(timeout=10_000)`.
  - Reset idle watchdog.
  - Returns `{ok: true}` or `{ok: false, error: str}`.
- [x] **T6.2** Implement `sn_browser_fill(session_id, selector, value,
  frame_selector?)` for non-sensitive fields:
  - Resolve frame, `locator.fill(value, timeout=10_000)`.
  - **`value` MUST NOT appear in tool response, logs, or MCP server stdout/stderr.**
  - Returns `{ok: true}` or `{ok: false, error: str}`.
- [x] **T6.2a** Implement `sn_browser_fill_credential(session_id, selector,
  instance_id, frame_selector?)` — agent never sees the plaintext:
  - Read credential directly via `_secret(instance_id, "tester_password")`
    (same secrets.json as `@core`).
  - If empty → `{ok: false, error: "no tester_password stored"}`.
  - `locator.fill(password, timeout=10_000)`.
  - `password` variable must not appear in any return value, log line, or
    exception message.
  - Returns `{ok: true}` or `{ok: false, error: str}`.
- [ ] **T6.2b** Security test for T6.2a: confirm that after calling
  `sn_browser_fill_credential`, the MCP server's captured stdout/stderr contains
  no substring from the stored `tester_password` value.
- [x] **T6.3** Implement `sn_browser_select_option(session_id, selector, value,
  frame_selector?)` → `{ok: true/false}`.
- [x] **T6.4** Implement `sn_browser_get_text(session_id, selector,
  frame_selector?)` → `{ok: true, text: str}` or `{ok: false, error}`.
- [x] **T6.5** Implement `sn_browser_evaluate(session_id, expression,
  frame_selector?)` → `{ok: true, result: any}` or `{ok: false, error}`.
- [ ] **T6.6** Verify T6.2 security: inspect MCP server stdout after a `fill` call
  — confirm the test value does not appear anywhere in the output.

### T7 — Screenshot tool

- [x] **T7.1** Implement `sn_browser_screenshot(session_id)`:
  - Save to `$KIROCREW_SCRATCH/<session_id>_<timestamp>.png`.
  - Returns `{ok: true, path: str}`.
- [ ] **T7.2** Test: take screenshot of `https://example.com`, confirm file exists
  and is non-empty PNG.

### T8 — Cursor overlay

- [x] **T8.1** Implement `_animate_cursor(page, x, y)` with the CSS injection from
  design §3.6. Blue circle, 300 ms CSS transition, `pointer-events: none`.
- [ ] **T8.2** Test: navigate to a page, call `sn_browser_click` with
  `SERVICENOW_BROWSER_SHOW_CURSOR=1`, take screenshot immediately after — cursor
  element `#__sn_agent_cursor` is visible in the DOM (check via `evaluate`).
- [ ] **T8.3** Test: `SERVICENOW_BROWSER_SHOW_CURSOR=0` → cursor element is NOT
  injected.

### T9 — MCP manifest + agent configs

- [x] **T9.1** Add `"browser"` entry to `mcpServers` in
  `agents/servicenow-tester.json` (both source + installed):
  ```json
  "browser": {
    "command": "python3",
    "args": ["backend/mcp_tools/browser_server.py"]
  }
  ```
- [x] **T9.2** Add `@browser/sn_browser_*` tools to `allowedTools` in
  `servicenow-tester.json`. Remove `execute_bash` if present.
- [x] **T9.3** Add same `browser` mcpServers + allowedTools to
  `servicenow-developer.json`.
- [x] **T9.4** Update `servicenow-tester` prompt: replace `playwright-cli`
  instructions with `@browser` tool calls. Login flow: `sn_browser_navigate` to
  `/login.do`, `sn_browser_fill` for the username field,
  `sn_browser_fill_credential` for the password field (passes `instance_id` only —
  agent never handles the password value), `sn_browser_click` for the submit
  button. Prompt explicitly states: "never pass a password as the `value` parameter
  of `sn_browser_fill`; always use `sn_browser_fill_credential` for credential
  fields".
- [x] **T9.5** Sync both agent configs to installed copy.
- [x] **T9.6** Validate both JSON files parse cleanly.

### T10 — Phase 1 backend tests

- [x] **T10.1** Write `backend/mcp_tools/test_browser_server.py` covering:
  - Registry helper: upsert / remove / stop-flag / atomic write.
  - `sn_browser_session_create` → session UUID returned, registry entry created.
  - `sn_browser_navigate` → title returned; session-expiry detection fires on
    `/login.do`.
  - `sn_browser_fill` → value not echoed in response.
  - `sn_browser_screenshot` → file exists at returned path.
  - `sn_browser_session_close` → registry entry removed, video path returned.
- [ ] **T10.2** All Phase 1 tests pass. Confirm no regression in existing backend
  tests (`pytest backend/ -q --ignore=backend/mcp_tools/test_browser_server.py`
  for the rest; then run browser tests separately with playwright installed).

---

## Phase 2 — CDP Screencast + Sessions Card

### T11 — Routes: session registry and stop endpoints

- [x] **T11.1** Add `list_browser_sessions` route handler: reads registry JSON,
  returns session list. Returns `[]` when registry file absent.
- [x] **T11.2** Add `stop_browser_session` route handler: reads registry, calls
  `set_stop_requested(session_id)`, returns `{ok: true}` (MCP server polls and
  closes within 2 s).
- [x] **T11.3** Register both routes in `register_routes`:
  - `AppRoute("GET", "/browser/sessions", list_browser_sessions)`
  - `AppRoute("DELETE", "/browser/sessions/{session_id}", stop_browser_session)`
- [x] **T11.4** Test: create a dummy registry entry in scratch, confirm
  `GET /browser/sessions` returns it; confirm `DELETE` sets `stop_requested: true`.

### T12 — CDP relay in MCP server

- [x] **T12.1** Add `websockets` to `browser_requirements.txt`
  (`websockets==12.0` — pinned).
- [x] **T12.2** Implement `_start_stream_relay(session)` in `browser_server.py`:
  - Start asyncio WebSocket server on `localhost:0` (OS-assigned port).
  - Record port in registry (`stream_port: N`).
  - Start CDP `Page.startScreencast` (JPEG, quality 75, 1280×800).
  - On each `Page.screencastFrame`: ACK, broadcast
    `{"type":"frame","data":"<b64>"}` to connected relay clients.
- [x] **T12.3** Emit `{"type":"cursor","x":N,"y":N}` from `_animate_cursor`
  to the relay before each click.
- [x] **T12.4** Call `_start_stream_relay` at the end of `sn_browser_session_create`.
- [x] **T12.5** On `sn_browser_session_close`: `Page.stopScreencast`, close relay
  server, clear `stream_port` in registry.

### T13 — Routes: WebSocket stream proxy

- [x] **T13.1** Add `browser_stream_ws` WebSocket route handler:
  - Upgrade connection.
  - Read `stream_port` from registry for `session_id`; 404 if missing.
  - Connect to `ws://localhost:{stream_port}`.
  - Proxy frames bidirectionally until either side closes.
- [x] **T13.2** Register: `AppRoute("GET",
  "/browser/sessions/{session_id}/stream", browser_stream_ws)` (WebSocket upgrade).

### T14 — UI: `SessionsCard.tsx`

- [x] **T14.1** Create `ui/src/features/browser-sessions/SessionsCard.tsx`:
  - Polls `GET /browser/sessions` every 5 s via `useSndApi`.
  - Renders empty state: "No active browser sessions".
  - Renders session rows with: truncated UUID, agent name, URL, elapsed timer,
    status dot, `▶ View` expand button, `■ Stop` button.
  - `▶ View` toggles `<BrowserStream sessionId={id} />` inline.
  - `■ Stop` calls `DELETE /browser/sessions/{id}`.
- [x] **T14.2** Add `SessionsCard` to `App.tsx` main page, below `AgentsCard`.

### T15 — UI: `BrowserStream.tsx`

- [x] **T15.1** Create `ui/src/features/browser-sessions/BrowserStream.tsx`:
  - Two stacked `<canvas>` elements (1280×800): base (JPEG frames) + overlay
    (cursor).
  - WebSocket connects on mount to
    `/api/apps/servicenow/browser/sessions/{sessionId}/stream`.
  - `frame` messages: decode base64 JPEG → draw to base canvas.
  - `cursor` messages: clear overlay canvas, draw blue circle at `(x, y)` with
    `requestAnimationFrame` fade-out after 600 ms.
  - WebSocket closes on component unmount (session stays alive).
  - Auto-reconnects (3 retries with 1 s delay) if connection drops.

### T16 — UI build and sync

- [x] **T16.1** Build UI with esbuild (standard command from T0 notes above).
  Confirm clean build, no errors.
- [x] **T16.2** Sync `dist/index.mjs` and all new `.tsx` sources to installed copy.

### T17 — End-to-end verification (T9 live verify)

- [x] **T17.1** Prerequisites:
  - Gateway restarted after T9.5 agent config changes.
  - Playwright + Chromium installed in the MCP server's Python environment.
  - PDI instance active and reachable.
- [x] **T17.2** Open a new `servicenow-tester` session from the Agents card.
- [x] **T17.3** Agent calls `sn_whoami` → confirms PDI as active instance.
- [x] **T17.4** Agent calls `sn_browser_session_create` → returns `session_id`.
  Sessions card in app UI shows the new session row.
- [ ] **T17.5** Click `▶ View` on the session row → `BrowserStream` canvas
  renders. Stream is live (frames appear within 2 s).
- [x] **T17.6** Agent navigates to `https://dev401046.service-now.com/login.do` →
  screenshot returned, embedded in chat, login form visible.
- [x] **T17.7** Agent fills credentials via `sn_browser_fill` → login succeeds.
  Cursor overlay visible on stream canvas during fill/click steps.
- [x] **T17.8** Agent calls `sn_browser_list_frames` → `gsft_main` frame identified.
- [ ] **T17.9** Agent uses Impersonate User → navigates as `abel.tuter`, screenshots
  the Incident form, confirms new incident submission as the impersonated user.
- [ ] **T17.10** Navigate to a different chat tab and back → stream reconnects,
  browser session unaffected.
- [x] **T17.11** Agent calls `sn_browser_session_close` → session row disappears
  from Sessions card; video path returned in response.
- [x] **T17.12** Mark T9 COMPLETE in `specs/tester-impersonation/tasks.md`.

---

## Completion criteria

Phase 1 complete when T0–T10 pass with all tests green and the tester agent can
log in to ServiceNow and interact with its UI via `@browser` tools.

Phase 2 complete when T11–T17 pass and T17.12 is checked off (T9 live verify done).
