# ServiceNow

![version](https://img.shields.io/badge/version-0.2.2-blue)
![macOS](https://img.shields.io/badge/macOS-supported-success?logo=apple&logoColor=white)
![Windows](https://img.shields.io/badge/Windows-experimental-yellow?logo=windows&logoColor=white)
![Linux](https://img.shields.io/badge/Linux-planned-lightgrey?logo=linux&logoColor=white)
![Web UI](https://img.shields.io/badge/Web_UI-via_Kiro_Crew_host-blueviolet?logo=googlechrome&logoColor=white)

**Develop, review, and verify ServiceNow integrations end to end — from a spec, across an API lane and a browser lane, with every write gated and logged.**

A Kiro Crew app that turns a ServiceNow instance into a first-class development target. It reads the instance deeply, plans changes as an approved spec, builds them through both the Table/scoped-record API and a real logged-in browser (Flow Designer, spoke wizards, UI-only steps), and independently verifies the result — all under per-instance CRUD permissions and an instance-tagged audit log.

> ServiceNow® is a registered trademark of ServiceNow, Inc. This app is an independent integration and is not affiliated with, endorsed by, or sponsored by ServiceNow, Inc.

---

<p align="center">
  <img src="assets/kirocrew_servicenow_0.png" alt="ServiceNow dashboard — instances, agents, sessions, and the instance-tagged activity log" width="900">
</p>

---

## Highlights

- **Spec-driven development** — every non-trivial change is planned Requirements → Design → Tasks and approved before any code is written.
- **Scoped-record creation that actually lands correctly** — a server-side provisioner creates records in the right application scope and update set, which the raw Table API cannot do on its own.
- **Deep read of existing flows and spokes** — a recursive flow-graph read with a cycle guard, surfacing connection *aliases* only, never secrets.
- **Two build lanes** — `sn_*` API tools for records, and a Playwright browser lane for Flow Designer, the spoke wizard, and any UI-only step.
- **Multi-instance with per-op CRUD permissions** — read / create / update / delete are granted independently per instance (dev full-CRUD, prod read-only), and enforced on every write.
- **Instance-tagged activity log** — every write is recorded against the instance it hit, so you can see exactly what the agent did where.

---

## The two lanes

### API lane (`core` MCP server — `sn_*` tools)

| Tool | Purpose |
|------|---------|
| `sn_whoami` | Report the active instance, roles, CRUD permissions, and provisioner install state |
| `sn_record` | Get / list / create / update / delete a record (scoped creates route through the provisioner) |
| `sn_bulk` | Bulk create / update / delete |
| `sn_add_worknote` | Append a work note (journal field) to a record |
| `sn_describe_table` | Describe a table's columns, references, and update-set tracking |
| `sn_app` | Inventory a scoped application's artifacts by type |
| `sn_update_set` | Read an update set and its captured updates (payloads redacted + capped) |
| `sn_flow` | List flows, or read one flow's graph (recursive, cycle-guarded) |
| `sn_run_atf_suite` / `sn_get_atf_results` | Run an ATF test suite and read recent results |
| `sn_audit_log` | Read the app's own instance-tagged write-audit trail |

Scoped creation requires the provisioner update set (`provisioner/update_set.xml`) imported once per instance.

### Browser lane (`@browsersession` MCP server — Playwright)

For work the API can't reach — Flow Designer, IntegrationHub spoke wizards, and UI-only verification:

- `sn_browser_session_create` / `sn_browser_session_close` — open and close a real logged-in browser session
- `sn_browser_navigate` / `sn_browser_current_url` / `sn_browser_list_frames`
- `sn_browser_click` / `sn_browser_fill` / `sn_browser_select_option`
- `sn_browser_fill_credential` / `sn_browser_fill_tester_credential` — credentials injected server-side, never exposed to the model
- `sn_browser_get_text` / `sn_browser_evaluate` — fast DOM reads (preferred over screenshots for verification)
- `sn_browser_screenshot` — evidence and visual checks

Every browser session is recorded to a per-session evidence folder (`{evidence}/sessions/{id}/{video,screenshots}`) and streamed live to the Sessions UI.

---

## Sessions UI

The **ServiceNow** dashboard page (sidebar) provides:

- **Instances** — register instances (OAuth Client Credentials or Basic), pick the active one, set per-op CRUD permissions, toggle **privacy mode** (blurs PII — credentials, SSN, phone, email — in the stream, video, and screenshots from the first frame), and set the evidence path.
- **Agents** — the 8 bundled agents and their access posture.
- **Active Sessions** — live browser sessions with a full-screen stream viewer (deep-linkable). The viewer flips from **live** to **ended** and dims the last frame when a session closes.
- **Saved Sessions** — completed sessions with their recorded video and screenshots. The list self-heals: a session whose process was killed abruptly still surfaces from its on-disk video.

---

## Working with the agents

- **Agents call each other.** Specialists can delegate to a sibling with `spawn_run` when a task needs another lane. The agent you are chatting with (the assistant or the architect) coordinates; the developer and tester never chain each other.
- **Dev-test loop (preview).** The developer builds in the Kiro Crew Browser panel and returns a `HAND-OFF` block; the tester verifies it and returns `RESULT: PASS|FAIL`. The coordinator repeats for up to 3 rounds, one browser agent at a time. Each browsing turn is recorded and can be replayed from the browser card in the chat.
- **Browser permissions.** The developer checks the instance's create/update/delete permissions before writing through the browser, and never types a password: sign in through the credentials sheet.

## Platform support

macOS is supported. Windows is experimental: the manifests ship a bare `python3` and relative script paths that are resolved to the real install at app load, but a fresh install on Windows has not been verified. Linux is not yet tested.

## Updates

The repository ships an `app-registry.json`. Add it as a registry in Kiro Crew settings and a newer `version` in `app.json` on `main` shows up as an update.

## The 8 agents

| Agent | Role | Access |
|-------|------|--------|
| `servicenow-assistant` | ServiceNow-aware coordinator — researches read-only and delegates specialist work | read-only + delegation |
| `servicenow-architect` | Solution architect — scoping, data model, integration topology, table design | read-only |
| `servicenow-developer` | Integration developer — plans as a spec and builds across both lanes | per-instance CRUD |
| `servicenow-admin` | Platform administrator — broadest access: full CRUD, update-set/scope management, provisioner ops | full CRUD |
| `servicenow-gatekeeper` | Change gatekeeper — reviews proposed changes, records verdicts/work notes | update only |
| `servicenow-tester` | Acceptance tester — independently verifies functionality as the real end users, in the browser lane | browser + read |
| `servicenow-security` | Security reviewer — standing-posture auditor (elevated access, ACLs, exposure) | read-only |
| `servicenow-kb` | Knowledge Base specialist — reviews and authors KB articles to ServiceNow best practices | KB read/write |

---

## Safety model

- **Read-only by default** — a newly registered instance grants no writes until you grant create/update/delete per op, per instance.
- **Confirm before write** — the assistant confirms every write with you before it runs.
- **Secrets never surface** — connection aliases and credential *names* only; values are injected server-side.
- **Audited** — every write is logged to the instance-tagged activity log; `sn_audit_log` reads it back.

---

## Retention crons

Two silent daily jobs keep evidence bounded:

- **`[ServiceNow] Audit Log Retention (90 days)`** — prunes audit entries older than 90 days.
- **`[ServiceNow] Session Recording Retention (90 days)`** — deletes session evidence folders (video + screenshots) older than 90 days.

---

## Use cases

- Build a Jira or Slack IntegrationHub spoke from a design — planned as a spec, built across both lanes, and verified on the instance.
- Review an existing integration and add features — reading its real flow graph before changing anything.

---

## Installation

Requires Kiro Crew. Install straight from this repository:

```bash
kirocrew app install https://github.com/kenspy/kirocrew-servicenow.git
kirocrew app enable servicenow
```

- `--ref v0.2.2` installs a specific release tag instead of `main`.
- Kiro Crew clones with your own git setup and keeps the clone under `~/.kiro/crew/app-git-checkouts/`.
- To install from a local checkout instead: `kirocrew app install /path/to/servicenow`.

Then open the **ServiceNow** page in the dashboard, register an instance, and import the provisioner update set (`provisioner/update_set.xml`) to enable scoped creation.

### Updating

```bash
git -C ~/.kiro/crew/app-git-checkouts/<clone folder> pull
kirocrew app update servicenow
```

`kirocrew app install` prints the clone folder. Your instances and settings are kept. To get a prompt when a new version is published, add this repository as a registry (see [Updates](#updates)).

## Configuration

Register one or more ServiceNow instances (OAuth Client Credentials or Basic) and pick the active one. New instances default to **read-only** until you grant create/update/delete per instance. Import the provisioner update set once per instance to enable scoped creation. Each instance's per-op CRUD permissions gate writes, and the assistant confirms every write before it runs.

## Development

```
servicenow/
├── app.json                  ← manifest (version, agents, mcpServers, ui, crons, permissions)
├── assets/                   ← store icon + hero images
├── agents/                   ← 8 agent definitions
├── skills/servicenow-development/  ← the integration-development workflow skill
├── steering/                 ← per-agent steering docs
├── backend/
│   ├── routes.py             ← dashboard API + live-stream proxy + session-view page
│   ├── mcp_tools/            ← core (sn_*) + browser (sn_browser_*) MCP servers
│   ├── domains/              ← instances, audit
│   ├── crons/                ← retention jobs
│   └── shared/               ← config, servicenow client, auth
├── provisioner/              ← scoped-create update set + resource_provision.js
├── ui/                       ← dashboard page (React → dist/index.mjs)
└── specs/                    ← feature specs (Requirements → Design → Tasks)
```

Agent and skill edits take effect on the next agent invocation. Backend changes to MCP servers require a new browser session (or gateway restart); `routes.py` changes reload with `kirocrew app disable servicenow && kirocrew app enable servicenow`.
