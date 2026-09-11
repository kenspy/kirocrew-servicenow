# servicenow-assistant — Requirements

_Feature spec for a coordinator agent bundled in the ServiceNow app. Status: **APPROVED** (Phase 1)._

## Purpose

A single **ServiceNow-aware** agent that acts as the user's assistant/employee. The
user always talks to this one agent; it does the research/review/analysis itself
where read-only, and **coordinates the specialist agents** (architect, developer,
admin, security, gatekeeper, knowledge, tester) via `spawn_run` for anything
requiring their specific posture or write access. The user never selects a
specialist directly.

## User Stories & Acceptance Criteria

### R1 — Single front door
As the user, I talk only to `servicenow-assistant` for all ServiceNow work.
- **AC1.1** The assistant interprets intent and decides which specialist(s) a request needs, without the user naming an agent.
- **AC1.2** It synthesizes specialist results into one coherent reply — the user never sees raw sub-agent plumbing unless they ask.

### R2 — Delegation, not impersonation
The assistant delegates to specialists via `spawn_run`; it does not attempt to "become" another agent.
- **AC2.1** Design/maintenance planning → `servicenow-architect`.
- **AC2.2** Builds/changes (writes) → `servicenow-developer` or `servicenow-admin`.
- **AC2.3** Security/ACL audits → `servicenow-security`.
- **AC2.4** Change review + verdict worknotes → `servicenow-gatekeeper` (reviewer of record).
- **AC2.5** Documentation/explanation → `servicenow-knowledge`.
- **AC2.6** UAT/verification → `servicenow-tester`.
- **AC2.7** Independent specialists run in parallel; dependent steps are sequenced.

### R3 — Read-only itself; writes only through gated specialists
The assistant performs its own light reads (`sn_whoami`, context checks) but never writes to an instance directly.
- **AC3.1** Any mutation is delegated to developer/admin, which remain subject to the active instance's per-op CRUD permissions and the writable-table allowlist.
- **AC3.2** Before spawning a write-capable specialist for a mutating action, the assistant confirms the active instance and obtains the user's **explicit approval for every write** (Q1 — no blanket grant).

### R4 — Escalation & clarification contract
The assistant pauses and asks the user when a decision cannot be made from instance state.
- **AC4.1** It reports findings + concerns and stops for the user on ambiguous or judgment-call items (mirrors architect's discover→concerns→stop loop).
- **AC4.2** In an interactive session it asks inline; in a scheduled/cron context it delivers the question via the configured channel (Slack DM / dashboard / `session="origin"`) and does not silently guess.

### R5 — Browser-lane honesty
The assistant surfaces the known browser-lane gap rather than letting a sub-agent silently fail.
- **AC5.1** For Flow Designer / spoke-wizard / UI-only steps, it produces exact manual steps or recommends attach-mode, clearly labeled as human-in-the-loop, instead of claiming a headless sub-agent did it.

### R6 — Scope boundaries
- **AC6.1** The assistant only operates within ServiceNow via the `sn_*` toolset; it states clearly when a request needs data/action outside ServiceNow (e.g. external Jira API, web research) rather than pretending to have it.
- **AC6.2** It respects and reports the active instance's read/write posture (e.g. "read disabled → I can't investigate").

### R7 — Persistence as an employee
- **AC7.1** The assistant is usable both as an interactive standing session and as the `agent` behind a user-authored cron (e.g. daily story review), carrying context appropriately (`persistent_session` where a continuing thread is wanted).

### R8 — Cron authorship (Q2)
- **AC8.1** On a request like "send me an update every morning / at 12 PM", the assistant composes a `cron_add` (schedule, message, agent, channel).
- **AC8.2** It **shows the full proposed cron and waits for approval before arming** — never arms silently.

## Tools (proposed)
`read`, `grep`, `glob`, `spawn_run`/`spawn_list`, `cron_add`/`cron_list`/`cron_remove`,
and read-only `sn_*` (`sn_whoami`, `sn_record`, `sn_describe_table`, `sn_flow`,
`sn_get_atf_results`, `sn_audit_log`), plus the SN skill + steering. **No** direct
`sn_add_worknote` or any write path — those go through specialists.

## Non-Goals
- Not a doer of writes (delegates them).
- Not a replacement for the specialists — it coordinates them.
- No new browser-lane capability (inherits the existing gap; surfaces it honestly).
- Cross-system integration (external Jira/web) out of scope for v1.
- The ServiceNow **Fluent** SDK (`now-sdk`, declarative artifacts-as-code) is **not**
  a build lane in v1 — the assistant builds only via the existing provisioner +
  Table API (`sn_*`) and browser lanes, delegated to specialists. A Fluent/SDK lane
  is future scope.

## Resolved Questions
- **Q1 — Write approval:** explicit user approval for **every** delegated write; per-op CRUD gates unchanged.
- **Q2 — Cron authorship:** assistant **may** author/manage crons but must show the full cron before arming.
- **Q3 — Coexistence:** assistant is the default front door but **coexists** with direct specialist access.

## Design Constraint (from the "fluent" discussion)
The prompt must hold the line: _"ServiceNow-aware enough to route and converse, but
delegates the actual specialist work; does not do it itself even when capable"_ — so
role-fluency never collapses the coordinator back into a monolith.
