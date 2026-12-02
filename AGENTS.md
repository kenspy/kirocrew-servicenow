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

### 1. Two-tree sync — edit source, then copy to installed
There are **two** copies of this app:
- **Source** (edit here): `apps-src/servicenow/`
- **Installed** (what the host runs): `~/.kiro/crew/apps/servicenow/`

**Every backend edit must be synced to the installed tree** or the running app won't see it:
```bash
cp <src>/backend/.../file.py <installed>/backend/.../file.py
```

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
Never commit a machine-specific interpreter or home-directory path. The app and agent
manifests ship a bare `python3` plus relative script paths, and the heal hooks in
`backend/routes.py` pin them to the real install at app load.

### 4. Reload mechanics (no full restart needed for most changes)
- **`routes.py`** → `kirocrew app disable servicenow && kirocrew app enable servicenow`
  (reloads route hooks in ~5s, no gateway restart).
- **`backend/mcp_tools/*.py`** (MCP servers) → require a **new** browser/MCP session
  (a fresh MCP process spawns per session); a gateway restart also works.
- **UI** → rebuild the bundle, sync, reload the page:
  ```bash
  cd ui && npx esbuild src/App.tsx --bundle --format=esm --jsx=automatic \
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

## Testing & verification

- Backend has pytest suites under `backend/domains/*/test_*.py` and `backend/mcp_tools/test_*.py`.
- Prefer fast DOM reads (`sn_browser_get_text` / `sn_browser_evaluate` / `current_url`)
  over screenshots for verifying browser-lane behavior; screenshots are for evidence.
- Clean up temporary files created during verification.
