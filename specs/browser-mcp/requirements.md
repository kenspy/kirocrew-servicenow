# Browser MCP Server — Requirements

## Status: DRAFT — awaiting approval

## Background

The ServiceNow UI16/Next-Experience shell renders its content inside nested iframes
and web components that the KiroCrew native `browser` MCP tool cannot traverse: its
accessibility-tree snapshot returns empty inside those frames, leaving agents with no
refs to click. The existing workarounds (shell-based `playwright-cli`, attach mode)
require either broad shell access or manual user setup and do not survive tab
navigation.

This spec defines a dedicated Playwright-based browser MCP server (`@browser`) that
gives agents frame-piercing DOM control over a managed Chromium session, and a
companion live-view stream that lets users watch the agent work in real time without
losing the session when they navigate to a different chat tab.

The design follows two phases:

- **Phase 1** — `@browser` MCP server: typed tools, session-UUID lifecycle,
  headless Chromium with `--no-sandbox` auto-detection.
- **Phase 2** — CDP screencast stream: WebSocket relay and in-app live-view panel.

---

## Goals

1. Agents can navigate, click, fill forms, and read DOM content inside ServiceNow's
   iframe shell without any shell-level tool access.
2. The browser session persists across user tab-navigation — the agent keeps working
   even when the user is looking at a different chat.
3. Users can watch the agent's browser session live in the app panel without having
   to stay on that tab.
4. The feature works cross-platform (macOS, Windows, Linux) with a single one-time
   provisioner step and no manual display infrastructure.
5. Credentials passed to browser tools are never echoed or logged.

## Non-goals (v1)

- Bidirectional user control (user cannot take over mouse/keyboard from the stream).
- Playwright test recording or ATF authoring (agents run existing ATF via `@core`,
  not via `@browser`).
- Multi-instance parallel browser sessions in the same agent turn (one session per
  MCP server process is sufficient for UAT).
- noVNC / Xvfb support (deferred to a future Linux-server operator guide).

---

## Phase 1 — `@browser` MCP Server

### R1.1 — Session lifecycle

The `@browser` MCP server exposes a session create/destroy model keyed by a stable
UUID. A session encapsulates one Playwright `BrowserContext` (one isolated browser
profile with its own cookies, storage, and auth state).

- **R1.1.1** — `sn_browser_session_create()` starts a new browser context and
  returns a `session_id` (UUID). At most one active session exists per MCP server
  process; calling create while one is active returns the existing `session_id`.
- **R1.1.2** — `sn_browser_session_close(session_id)` tears down the context,
  releasing Chromium resources. The agent calls this at the end of a test run.
- **R1.1.3** — If the MCP server process exits (agent session ends), Playwright's
  context manager closes all open contexts automatically. No orphaned Chromium
  processes are left behind.
- **R1.1.4** — An inactivity timeout of 30 minutes: if no tool call arrives for
  30 minutes the server closes the context and logs a warning. The timeout is
  configurable via `SERVICENOW_BROWSER_IDLE_TIMEOUT_SECS` env var.

### R1.2 — Navigation

- **R1.2.1** — `sn_browser_navigate(session_id, url)` navigates the page to `url`
  and waits for `networkidle` or a configurable timeout (default 30 s). Returns
  `{ok: true, title: str, url: str}`.
- **R1.2.2** — `sn_browser_current_url(session_id)` returns the current page URL
  and title without navigating.

### R1.3 — Frame traversal

ServiceNow wraps its UI in iframes (e.g. `gsft_main`, `gsft_nav`). The agent must
be able to address elements inside those frames.

- **R1.3.1** — Every interaction tool (`click`, `fill`, `get_text`, `evaluate`,
  `select_option`) accepts an optional `frame_selector` parameter: a CSS selector
  or `name=` attribute for the target iframe (e.g. `"iframe[name='gsft_main']"`).
  When omitted, the action targets the top-level page frame.
- **R1.3.2** — Frame resolution is recursive: `frame_selector` may be a
  pipe-separated chain for nested iframes
  (`"iframe[name='gsft_main']|iframe#inner"`). Each segment is resolved in turn.
- **R1.3.3** — If the named frame is not found within 10 s, the tool returns
  `{ok: false, error: "frame not found: <selector>"}` rather than raising.

### R1.4 — Interaction tools

- **R1.4.1** — `sn_browser_click(session_id, selector, frame_selector?)` clicks the
  first element matching `selector` (within the resolved frame). Waits up to 10 s
  for the element to be visible and enabled. Returns `{ok: true}` or
  `{ok: false, error: str}`.
- **R1.4.2** — `sn_browser_fill(session_id, selector, value, frame_selector?)`
  fills a non-sensitive input or textarea with an agent-supplied value. `value`
  is never echoed in the tool response and never logged. Returns `{ok: true}`
  or `{ok: false, error: str}`. Use this for plain text fields (search boxes,
  form fields, URLs). Do NOT use for passwords or credentials — use
  `sn_browser_fill_credential` instead.
- **R1.4.2a** — `sn_browser_fill_credential(session_id, selector, instance_id,
  frame_selector?)` fills a password or credential field **without the agent
  ever seeing the plaintext value**. The MCP server fetches the tester credential
  from the app backend's `GET /instances/tester-credential?id={instance_id}`
  internally, fills the field directly, and returns only `{ok: true}` or
  `{ok: false, error: str}`. The credential value never appears in the agent's
  tool call arguments, model context, turn logs, or MCP server stdout/stderr.
- **R1.4.3** — `sn_browser_select_option(session_id, selector, value,
  frame_selector?)` selects a `<select>` option by value or label. Returns
  `{ok: true}` or `{ok: false, error: str}`.
- **R1.4.4** — `sn_browser_get_text(session_id, selector, frame_selector?)` returns
  the `innerText` of the first matching element. Returns
  `{ok: true, text: str}` or `{ok: false, error: str}`.
- **R1.4.5** — `sn_browser_evaluate(session_id, expression, frame_selector?)`
  evaluates a JavaScript expression in the frame context and returns the serialized
  result. Restricted to read-only expressions by convention (not enforced
  mechanically); the tool description instructs the agent accordingly.
- **R1.4.6** — **Cursor overlay**: before executing `sn_browser_click`, the server
  injects a CSS cursor indicator into the page that animates to the target element's
  bounding-box center over 300 ms, pauses briefly, then is removed after the click.
  The overlay is rendered inside the page DOM, so it appears in the CDP screencast
  stream (visible in the live-view canvas) without requiring headed mode. Enabled
  by default; toggled off via `SERVICENOW_BROWSER_SHOW_CURSOR=0`. The cursor style
  is a semi-transparent circle with a pulsing ring — clearly artificial, never
  mistaken for the OS cursor.

### R1.5 — Screenshot

- **R1.5.1** — `sn_browser_screenshot(session_id)` captures a full-page PNG
  screenshot, saves it to `$KIROCREW_SCRATCH/<session_id>_<timestamp>.png`, and
  returns `{ok: true, path: str}`.
- **R1.5.2** — The agent reads the returned path using its file-read tool (Image
  mode) to reason about the visual state of the page.
- **R1.5.3** — Screenshots are stored in scratch (reclaimed automatically when the
  process ends) and are NOT persisted to the audit log or app data directory.

### R1.6 — Cross-platform Chromium launch

- **R1.6.1** — The MCP server detects whether it is running inside KiroCrew's
  agent sandbox by checking `KIROCREW_SANDBOX_ACTIVE=1`. When set, Chromium is
  launched with `args=["--no-sandbox"]`. Otherwise it launches without that flag,
  preserving Chromium's own sandbox for security.
- **R1.6.2** — An explicit opt-in env var `SERVICENOW_BROWSER_NO_SANDBOX=1`
  forces `--no-sandbox` regardless of the sandbox detection, for CI and container
  environments.
- **R1.6.3** — `headless` defaults to `True`. Setting
  `SERVICENOW_BROWSER_HEADLESS=0` launches in headed mode (a real visible Chromium
  window on the user's display), which is useful for debugging and demos.
- **R1.6.4** — The server uses `playwright.chromium` (Chromium, not Chrome or
  Firefox) for consistency across platforms and because the Playwright-managed
  Chromium binary is pinned to a known version by `playwright install chromium`.

### R1.7 — Prerequisites and provisioner

- **R1.7.1** — `playwright` is added to the app's `requirements.txt`
  (pinned version, e.g. `playwright==1.47.0`).
- **R1.7.2** — `playwright install chromium` is executed as a one-time provisioner
  step (added to the app's install/provisioner flow). This downloads the
  platform-appropriate Chromium binary managed by Playwright.
- **R1.7.3** — The `@browser` MCP server manifest entry uses bare `"python3"` as
  the command (resolved to the CA-equipped bundled interpreter by the gateway's
  `resolve_stdio_command` — same as `@core`).

### R1.8 — Agent tool grants

- **R1.8.1** — The `servicenow-tester` agent's `allowedTools` gains the `@browser`
  tools (`@browser/sn_browser_navigate`, `@browser/sn_browser_click`, etc.). It
  does **not** gain `execute_bash` — the browser tool replaces the need for shell
  access.
- **R1.8.2** — The `servicenow-developer` agent gains the same `@browser` tools for
  browser-lane build steps (Flow Designer, spoke wizard, UI-only configuration).

---

## Phase 2 — CDP Screencast Live View

### R2.1 — Session stream endpoint

- **R2.1.1** — When a browser session is active, the app backend exposes a
  WebSocket endpoint at
  `/api/apps/servicenow/browser/sessions/{session_id}/stream`.
- **R2.1.2** — On connect, the backend starts a CDP `Page.startScreencast` session
  (JPEG, quality 75, max dimensions 1280×800) on the active Playwright page and
  forwards each frame to the WebSocket client as a base64-encoded JPEG string.
- **R2.1.3** — On client disconnect, `Page.stopScreencast` is called. The browser
  session and Playwright context remain alive — only the stream is paused.
- **R2.1.4** — When the client reconnects to the same `session_id`, streaming
  resumes. Frames missed while disconnected are not replayed.
- **R2.1.5** — The stream endpoint requires the standard app auth token. Unauthenticated
  connections are rejected with 401.

### R2.2 — Session registry endpoint

- **R2.2.1** — `GET /api/apps/servicenow/browser/sessions` returns the list of
  currently active session UUIDs and their status (`{session_id, agent, created_at,
  current_url, idle_since, status}`). The Sessions card polls this every 5 seconds.
- **R2.2.2** — The stream WebSocket payload is a JSON envelope:
  `{type: "frame", data: "<base64-jpeg>"}` for screen frames, and
  `{type: "cursor", x: N, y: N}` for cursor position updates emitted just before
  each click. The UI canvas layer renders the cursor indicator at the reported
  coordinates, synchronized with the stream frames.
- **R2.2.3** — The `@browser` MCP server notifies the app backend of session
  create/close events. Implementation options (shared scratch file vs. lightweight
  HTTP endpoint vs. in-process registry) are deferred to Design (Open Question 1).

### R2.3 — Sessions card (UI)

- **R2.3.1** — The app's ServiceNow page includes a persistent **Browser Sessions**
  card, always visible alongside the Instances and Agents cards. It renders in all
  states: active sessions, and a calm empty state ("No active browser sessions").
- **R2.3.2** — Each active session is shown as a row with: session UUID (truncated),
  the agent that created it (e.g. `servicenow-tester`), current page URL, elapsed
  time since creation, and a status indicator (active / idle / closing).
- **R2.3.3** — Clicking a session row expands it to show the live-view stream: a
  `<canvas>` element that renders incoming JPEG frames from the WebSocket at
  `/browser/sessions/{session_id}/stream`. The stream auto-connects on expand and
  pauses on collapse (server keeps the session alive either way).
- **R2.3.4** — The canvas renders a cursor overlay annotation layer on top of the
  JPEG frames when the agent is actively clicking (the cursor position is broadcast
  alongside the stream frames — see R2.2). This gives the user visual confirmation
  of what the agent is doing without requiring headed mode.
- **R2.3.5** — Each session row has a **Stop** button that calls
  `DELETE /browser/sessions/{session_id}`, which closes the Playwright context and
  removes the session from the registry. The agent is notified via the MCP tool
  response on its next call (session-not-found error).
- **R2.3.6** — When the user navigates to another chat tab and returns, the canvas
  reconnects to the same stream URL automatically. The Playwright session and browser
  state are unaffected by tab navigation.
- **R2.3.7** — The Sessions card polls `GET /browser/sessions` every 5 seconds to
  refresh the session list. Active sessions auto-appear; closed sessions auto-disappear.

### R2.4 — Video recording (evidence artifact)

- **R2.4.1** — When a browser session is created, the Playwright context is
  initialized with `record_video_dir=$KIROCREW_SCRATCH/browser-sessions/{session_id}/`
  so Playwright automatically records the full session as a `.webm` file.
- **R2.4.2** — When the session is closed, the recording is finalized. The file
  path is returned in the `sn_browser_session_close` response so the agent can
  attach it as evidence (e.g. save as an artifact or reference in the test report).
- **R2.4.3** — The recording is stored in scratch (reclaimed with the process) unless
  the agent explicitly copies it to a persistent location.

---

## Security constraints

- **S1** — `sn_browser_fill` values are never logged, never echoed in tool responses,
  and never included in audit records. The MCP server's logging omits all `value`
  parameters for fill operations.
- **S2** — `sn_browser_evaluate` is documented as read-only by convention and its
  description warns against mutation. No mechanical enforcement in v1 (deferred to
  a future allowlist of safe expression patterns).
- **S3** — `--no-sandbox` is only applied when running inside KiroCrew's agent
  sandbox (auto-detected) or when explicitly opted in. It is never the unconditional
  default.
- **S4** — The stream WebSocket endpoint requires the same app auth token as all
  other app API routes. It is not publicly accessible.
- **S5** — Screenshots and video recordings land in `$KIROCREW_SCRATCH` (session-
  scoped, auto-reclaimed). They are never written to the app data directory or the
  audit log.
- **S6** — `sn_browser_fill_credential` is the mandatory path for all credential
  fields. The credential is fetched server-side inside the MCP process and is never
  present in the agent's tool-call arguments, the model's context window, KiroCrew's
  turn logs, or MCP server output. The agent is instructed (via prompt) to always
  use `sn_browser_fill_credential` for the password field and never pass a password
  as the `value` parameter of `sn_browser_fill`.

---

## Open questions (to resolve in Design)

1. **IPC between `@browser` MCP server and the app routes process**: since the MCP
   server is a subprocess of kiro-cli (not the gateway routes process), session
   state must be shared across processes. Options: (a) a small shared file in
   `$KIROCREW_SCRATCH`, (b) a local socket, (c) the `@browser` server also exposes
   a lightweight HTTP endpoint that routes can poll. Design phase picks one.

2. **Frame-selector UX**: should the agent discover frame names via a
   `sn_browser_list_frames(session_id)` tool, or is it expected to know ServiceNow's
   standard frame names (`gsft_main`, `gsft_nav`) from its prompt/steering? A
   discovery tool is more robust across SN versions.

3. **Playwright version pinning**: Playwright bundles its own Chromium; the version
   should be pinned in `requirements.txt` to avoid silent behaviour changes on
   `pip install --upgrade`.
