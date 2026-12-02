# AGENTS.md

Conventions for anyone — human or AI agent — working on the **ServiceNow** Kiro Crew app.
Read this before making changes. It captures the non-obvious rules that will bite you otherwise.

---

## What this project is

A Kiro Crew **app** (not a standalone service): a Python backend + MCP servers + a React
dashboard page, installed into a local Kiro Crew host. It develops/reviews/verifies
ServiceNow integrations across an API lane (`sn_*` tools) and a Playwright browser lane.

See `README.md` for the feature overview and `CONTRIBUTING.md` for the git workflow.

---

## Directory layout

```
servicenow/
├── app.json              manifest — version, agents, mcpServers, ui, crons, permissions
├── agents/               8 agent definitions (*.json)
├── steering/             per-agent steering docs (for the ServiceNow specialist agents,
│                         NOT for repo/dev tooling — don't put git rules here)
├── skills/servicenow-development/   the integration-development workflow skill
├── backend/
│   ├── routes.py         dashboard HTTP API + live-stream proxy + session-view page
│   ├── mcp_tools/        core (sn_*) and browser (sn_browser_*) MCP servers
│   ├── domains/          instances, audit, records, flows, provisioner, review (+ tests)
│   ├── crons/            retention jobs
│   └── shared/           config, servicenow client, auth, permissions
├── provisioner/          scoped-create update set + resource_provision.js
├── docs/                 in-app how-to docs (Docs menu)
├── scripts/ci_checks.py  repository checks run by CI and the release workflow
├── .github/workflows/    CI on pull requests, gated Release workflow
└── ui/                   dashboard page (React → dist/index.mjs)
```

---

## Critical conventions (these WILL bite you)

### 1. Edit the source, then update the install
There are **two** copies of this app:
- **Source** (edit here, under git): your clone of this repository.
- **Installed** (what the host runs): `~/.kiro/crew/apps/servicenow/`.

Never edit only the installed copy: the next update overwrites it with the source.
To apply source changes, run:
```bash
kirocrew app update servicenow
```
It replaces the app's files and keeps its data (`~/.kiro/crew/app-data/servicenow/`:
instances, secrets, audit log). The gateway accepts it only from the owner's own
terminal or the app's Update button, not from an agent's shell.

### 1b. Manifest rules the gateway enforces
- Every Kiro Crew tool an agent grants (`@kirocrew-core/<tool>` in `allowedTools`) must
  be listed in `app.json` `permissions.mcpTools`, or Kiro Crew withholds it from every
  agent of the app.
- Declared `crons` need `"cron": true` under `permissions`, or the update is refused.
- **MCP servers are declared once, in `app.json` `mcpServers`**, with a bare `python3`
  and a script path relative to the app. Kiro Crew launches each one with its own
  interpreter and the real install path, and exposes it to agents as
  `@servicenow:<server>` (`@servicenow:core`, `@servicenow:browsersession`). Agent files
  declare **no** `mcpServers` and refer to tools as `@servicenow:core/sn_record`.
- Agent file resources use the `{APP_ROOT}` placeholder the gateway renders, e.g.
  `file://{APP_ROOT}/steering/**/*.md`. A relative `file://.kiro/...` path resolves
  against the chat's folder, not the app, and silently loads nothing.
- Cron `script` paths are relative to the app (`backend/crons/prune_audit.py:prune_audit`);
  a path outside the app is rejected.
- Kiro Crew launches app servers with `python -s` (no user site-packages);
  `browser_server.py` adds the user site back so `pip install --user playwright` works.
- `scripts/ci_checks.py` fails a PR that breaks any of these.

### 2. Relative imports in backend modules
`routes.py` and other backend modules loaded by the host **must use relative imports**
(`from .container import ...`, `from .mcp_tools.x import ...`) — **never** `from backend.X`.
Absolute `backend.*` imports fail at load time and the route hook fails soft → 500s.
Define a module-level `logger` before any `try/except` that might reference it.

### 3. Compile-check every backend edit
Use the Kiro Crew **gateway's bundled Python** (it has certifi + playwright and catches
encoding issues the system python misses). Its location depends on the OS and install; find
it with `kirocrew doctor` or by checking where the host app keeps its `backend-dist` folder,
and set it once:
```bash
BUNDLED_PY=<path to the gateway's python3.12>
"$BUNDLED_PY" -m py_compile <file.py>
```
Never commit a machine-specific interpreter or home-directory path (see 1b).

### 4. Reload mechanics
After `kirocrew app update servicenow`:
- **`routes.py`** and other backend modules are reloaded with the app.
- **Agents, prompts, steering and `backend/mcp_tools/*.py`** (MCP servers) take effect
  in a **new** chat session; an open session keeps the tools it started with.
- **UI** → rebuild the committed bundle (minified, to keep diffs small), update, then
  reload the page:
  ```bash
  cd ui && npx esbuild src/App.tsx --bundle --minify --format=esm --jsx=automatic \
    --external:react --external:react-dom --external:react/jsx-runtime \
    --external:@kirocrew/app-sdk --external:lucide-react \
    --external:@kirocrew/app-sdk/ui --outfile=dist/index.mjs
  ```

### 5. Secrets never surface
Work with connection **aliases** and credential **names** only — never values.
Credentials are injected server-side (`sn_browser_fill_credential`). Never log or echo
secret values. `secrets.json` is gitignored; never commit it.

### 6. UI depends on vendored shims
`ui/dist/index.mjs` is committed (so `kirocrew app install` needs no build step). The host
provides React etc. as externals; the standalone session-view page uses **vanilla JS**
(no React, no `/vendor` imports) because those shims only initialize inside the dashboard SPA.
Icons: use Unicode glyphs or `lucide-react` names the vendored shim actually exports.

---

## Session lifecycle (browser lane)

Browser/streaming sessions live only as long as the MCP process. A spawned sub-agent's
session dies when its turn ends. History is written on clean close (explicit close tool,
Stop button, or the idle watchdog); an abrupt process kill is reconciled from the on-disk
video by the history endpoint. Keep the idle timeout shorter than the process lifetime.

---

## Git workflow (summary — full detail in CONTRIBUTING.md)

- Branch off `main`: `<type>/<short-description>` where type is
  `feat` / `fix` / `docs` / `chore` / `refactor`.
- **Never push to `main`** — branch protection and a pre-push hook block it; open a PR (`gh pr create --base main`).
- The **CI** check must pass before a PR can merge. Run `python3 scripts/ci_checks.py` and `python3 -m pytest backend -q` locally first.
- Releases go through **Actions > Release** (see CONTRIBUTING.md), never a hand-made tag.
- One logical change per PR. Reference issues with `Closes #N`.
- **Squash and merge**; delete the branch after.
- One-time per clone: `git config core.hooksPath .githooks`.

---

## Docs and steering

- `docs/*.md` show in the app's Docs menu. Each starts with an `<!-- group: / order: -->`
  header and a `# Title`. The renderer supports headings, paragraphs, lists (one nested
  level), tables, code blocks, `code`, **bold** and links; keep docs to that subset.
- `steering/*.md` need frontmatter with `inclusion` and `description`. Steering is for
  the ServiceNow agents' standing rules, not repo tooling. Which browser an agent uses is
  defined in `steering/servicenow-browser-lanes.md`.

## Testing & verification

- Backend has pytest suites under `backend/domains/*/test_*.py`, `backend/mcp_tools/test_*.py`
  and `backend/test_*.py`. Playwright browser tests skip when Playwright is not installed.
- Prefer fast DOM reads (`sn_browser_get_text` / `sn_browser_evaluate` / `current_url`)
  over screenshots for verifying browser-lane behavior; screenshots are for evidence.
- Clean up temporary files created during verification.
