# ServiceNow Dev — Requirements

## Goal

A Kiro Crew **app** that lets agents perform ServiceNow **integration development**
end to end — read the instance, plan the change as a spec, build it across an API
lane and a browser lane, and test/verify the result — with Kiro Crew's persistent
memory, scheduled jobs, and background workers.

The app bundles into one installable, iterable, shareable unit:

1. an **MCP server** exposing ServiceNow instance tools (the API lane),
2. a **skill** encoding the spec-driven ServiceNow dev workflow,
3. **steering** carrying platform conventions and the write doctrine, and
4. **cron templates** for scheduled review and agile-story worknote generation.

Used privately first (`kirocrew app dev`), then released to other Kiro Crew users.

## Headline capabilities

1. **Integration development** — "Create a Jira Spoke following this design",
   "Review the Slack integration and add these features".
2. **Spec authoring** — every change planned as Requirements → Design → Tasks,
   listing what will be created/managed, approved before code.
3. **Scheduled agile-story worknotes** — a cron reviews pending stories and
   suggests/generates integration work notes.

## Confirmed write architecture (the core technical decision)

ServiceNow scope/update-set context cannot be reliably carried across stateless
Table API calls. Validated against the user's own production project
(`ServiceNow-PDI`), the rule is:

- **Updating an existing record** → plain Table API is correct; the record's
  identity already carries its scope. Use `sn_record` `op: update`.
- **Creating a new record inside a scoped app** → the **global Scripted REST
  provisioner** is the only reliable path: a server-side resource calls
  `gs.setCurrentApplicationId(<SCOPE_ID sys_id>)` then inserts, all in one server
  transaction. Plain Table API creates land in **Global** regardless of `sys_scope`.

This doctrine is enforced in **two layers**:
- **Steering (bundled, auto-loaded):** documents the create-vs-update split and the
  provisioner details, so any agent on any install starts knowing the rule.
- **Tool enforcement (the MCP server):** `sn_record` `op: create` for a scoped
  table transparently routes through the provisioner; a scoped create attempted via
  raw Table API is **refused**. The agent cannot create a scoped record the wrong
  way — it does not have to "remember" the procedure.

## Execution model — two lanes

- **API lane (this app's MCP server):** reads; updates/deletes on existing records;
  and creates routed through the provisioner.
- **Browser lane (platform Playwright — `browser` MCP tool / `playwright-cli`):**
  UI-only construction (Flow Designer graphs, IntegrationHub spoke wizard) and
  testing/verification with screenshot/GIF evidence.

## Requirements

### 1. Instance connections — multi-instance (v1)

**User story:** As a Developer, I want to register several ServiceNow instances (dev
PDI, test, prod) and develop against one at a time, each with its own permissions, so
I can safely read prod while only building in dev.

- THE SYSTEM SHALL maintain a **list of registered instances**, each with: name,
  URL, auth config, and a **per-instance CRUD permission set**
  `{ read, create, update, delete }` (each an independent boolean).
- Exactly **one instance is active at a time**; the active instance is the target of
  the agent's tool calls. THE SYSTEM SHALL let the user switch the active instance.
  (v1 develops against one instance at a time by design.)
- WHEN a newly registered instance is added THE SYSTEM SHALL default its permissions
  to **`read: true`, `create: false`, `update: false`, `delete: false`** — browsable
  but not writable until the operator opts in.
- WHEN configured THE SYSTEM SHALL authenticate to the active instance via **OAuth
  2.0** against `https://<instance>.service-now.com/oauth_token.do`; IF only Basic
  credentials are present THEN it SHALL fall back to HTTP Basic.
- WHEN a token expires THE SYSTEM SHALL refresh transparently and retry once.
- IF authentication fails THE SYSTEM SHALL return a clear, non-secret error; secrets
  SHALL never be logged or echoed.
- THE SYSTEM SHALL read credentials from the app's own configuration/environment,
  per instance.
- The cross-instance **comparison/drift** view is deferred (see Future Work); v1's
  read-any-active-instance capability lays its groundwork.

### 2. Read tools (gated by the active instance's `read` permission)

**User story:** As a Developer, I want agents to query the active instance so dev and
review are grounded in real state.

- All read tools operate against the **active instance** and SHALL be refused if that
  instance's `permissions.read` is false, with a message naming the disabled
  permission (NOT surfaced as an auth failure).

- `sn_record` `op: get | list` — `get(table, sys_id, fields?)`;
  `list(table, query, fields?, limit?)`. Limit defaults to 100; unbounded scans
  rejected; truncation/paging reported.
- `sn_flow` `op: get | list`:
  - `list(query?, scope?, active?, spoke?, trigger_type?, limit?)` → lightweight
    index (sys_id, name, scope, active, trigger, step count) for cheap discovery.
  - `get(identifier, depth?, include_io?, include_inactive?, format?)` → the flow's
    action graph: root (`sys_hub_flow`), trigger, ordered steps
    (`sys_hub_action_instance` → action type), **subflows recursed to `depth`
    (max 3, cycle-guarded)**, flow-logic containers (if/for-each/try), per-action
    inputs/outputs, and connection/credential **aliases only (never secret values)**.
    Action readability: spoke/OOB actions and flow logic read fully; custom action
    scripts read with graceful `unresolved[]` fallback; **Classic Workflows
    (`wf_workflow`) are detected and flagged, not misread** (a `sn_get_workflow`
    tool is out of scope for v1). Over-limit is reported via `truncated`.
- `sn_describe_table(table)` → columns, types, references, and **whether the table is
  update-set tracked** (informs the create path).
- `sn_get_atf_results(suite?)` → recent ATF run status and pass/fail counts.
- `sn_whoami()` → auth status, instance, roles, current scope, current update set,
  whether the provisioner is installed, and **the active instance's CRUD
  permissions**. IF `read` is disabled the connection cannot be probed; THE SYSTEM
  SHALL report "read disabled for this instance" rather than an auth error.
- `sn_audit_log()` → the app's own write-audit trail.

### 3. Write tools (gated per-op, opt-in, audited)

**User story:** As a Developer, I want writes explicit and off by default, correctly
scoped, captured in the right update set, and gated per operation per instance.

- Writes SHALL pass a **three-gate check**, outermost first:
  1. **the active instance's per-op permission** — `create` needs
     `permissions.create`, `update` needs `permissions.update`, `delete` needs
     `permissions.delete` (each independent);
  2. **global write mode** is on;
  3. **the target table is on the writable-table allowlist** (empty = block all).
- IF any gate fails THE SYSTEM SHALL refuse with a message naming which gate blocked
  it and the setting that unblocks it.
- `sn_record` `op: create | update | delete` — `(table, data | sys_id)`:
  - **create** of a scoped table SHALL route through the provisioner
    (§4); create via raw Table API for a scoped table SHALL be refused.
  - **update / delete** on an existing record SHALL use Table API directly.
- `sn_bulk` `op: create | update | delete` — an array of operations; bulk creates
  route through the provisioner in **one server transaction** (looped inserts),
  reporting per-item success/failure; bulk update/delete use Table API.
- `sn_add_worknote(table, sys_id, note)` — convenience over `update`, appends to the
  journal/work-notes field (the agile-story use case).
- `sn_run_atf_suite(sys_id)` — executes a test suite (write tier).
- WHEN any write executes THE SYSTEM SHALL record an audit entry (**instance**, tool,
  table, sys_id, scope, resolved update set, timestamp, outcome), readable via
  `sn_audit_log`.
- **Dropped:** `sn_update_set` (its `create` is `sn_record("create","sys_update_set")`;
  `set_current`/`commit`/`move` are unreliable-over-REST or human-only).

### 4. The Scripted REST provisioner (scoped creation)

**User story:** As a Developer, I want new scoped records created in the correct scope
and update set every time, without the agent having to remember the procedure.

- THE SYSTEM SHALL ship a **global-scope** Scripted REST API provisioner as an
  importable **update set** bundled with the app; the developer imports it once.
- THE provisioner SHALL accept a payload of records to create plus a target
  `scope` (a `sys_scope` **sys_id**) and/or update set (a `sys_update_set` **sys_id**,
  validated 32-char hex), call `gs.setCurrentApplicationId(<SCOPE_ID>)` (and set the
  update set) server-side, insert the records **in one transaction**, then restore
  prior context — restoring even on failure.
- THE provisioner SHALL follow the proven constraints from the reference project:
  **one API, many resources** (3–7 components per resource, ~50KB script limit);
  **SCOPE_ID is a sys_id, not the scope string**; **ES12 enabled** per resource;
  **verify-after-op** (query the record back, confirm `sys_scope` + `sys_updated_on`).
- `sn_whoami` SHALL report whether the provisioner is installed; IF a scoped create
  is requested and it is absent THEN THE SYSTEM SHALL refuse with install guidance.

### 5. Spec-driven dev workflow (skill)

- THE SYSTEM SHALL ship a `servicenow-developer` skill driving the phased spec flow
  (Requirements → Design → Tasks), one phase at a time, pausing for approval.
- The skill SHALL read project steering first, enumerate every ServiceNow artifact a
  change creates/manages (with its scope + capture target), and direct the two-lane
  (API vs browser) decision.
- Spec files SHALL follow the Kiro CLI `/spec` format.

### 6. Browser automation & SSO (Playwright)

- THE SYSTEM SHALL support the built-in `browser` MCP panel and `playwright-cli`.
- FOR an SSO/MFA instance THE SYSTEM SHALL default to **attaching to the user's
  logged-in browser** (`playwright-cli attach --extension`, `browser-auth` skill);
  a basic-auth dev instance MAY use the built-in panel.
- Steering SHALL state the API↔UI hand-off rule.

### 7. Test / verify (evidence)

**User story:** As a Developer, I want the agent to prove an integration works after
building it.

- WHEN a build step completes THE SYSTEM SHALL verify it — execute the flow, run an
  **existing** ATF suite via `sn_run_atf_suite`, or drive the UI — and capture
  screenshot/GIF evidence (`web-verify` / `browser-recording` skills), surfaced to the
  user.
- IF verification fails THE SYSTEM SHALL report the failure with evidence rather than
  claiming success.
- **v1 executes existing ATF suites but does NOT author them.** ATF *authoring*
  (creating test suites/steps after building an app) is deferred — see Future Work —
  because building ATF tests correctly is complex. `sn_run_atf_suite` (execute) and
  `sn_get_atf_results` (read) remain in v1.

### 8. Steering (platform conventions)

- THE SYSTEM SHALL install auto-loaded steering (ported from the reference project's
  proven doctrine, stripped of project-specific ids) covering: the **create-via-
  provisioner / update-via-Table-API split**, scoped-app rules, **update-set
  discipline and mandatory capture**, naming, ACL/security expectations, the API↔UI
  lane rule, discovery query patterns, and review checklists.
- WHEN steering contradicts a user request THE SYSTEM SHALL surface the conflict.

### 9. Scheduled workflows (crons)

- **Platform/integration review** cron (default daily), disabled until configured,
  silent when clean, checking at least: open/uncommitted update sets, recent ATF pass
  rate, coding-standard lint (hardcoded sys_ids, missing error handling, `gs.log` in
  scoped apps), and business-rule/ACL sanity.
- **Agile-story worknote** cron: review pending stories (`rm_story` /
  `rm_scrum_task`), suggest/generate integration work notes; writing requires write
  mode + the story table on the allowlist.
- WHEN a cron finds nothing actionable THE SYSTEM SHALL produce no notification.

### 10. Activity-log UI (dashboard)

**User story:** As a Developer, I want to see what the agent did to my ServiceNow
instance, so I have a durable, trustworthy record that chat scrollback can't provide.

- THE SYSTEM SHALL provide a dashboard page rendering the agent's **activity/audit
  log**: each create/update/delete with table, sys_id, scope, resolved update set,
  timestamp, success/failure, and a link to any verification evidence.
- THE log SHALL be filterable (by table, scope, update set, op, outcome, time range).
- THE page SHALL also show a **connection/safety status** panel: instance URL, auth
  state, write mode on/off, writable-table allowlist, and whether the provisioner is
  installed (from `sn_whoami`).
- THE page SHALL also show a **connection/safety status** panel for the **active
  instance**: instance URL, auth state, its CRUD permissions, global write mode,
  writable-table allowlist, and whether the provisioner is installed (from
  `sn_whoami`), plus an **active-instance switcher** over the registered instances.
- **v1 manages multiple instances but develops against one active instance at a
  time.** Every activity-log entry is tagged with its instance and filterable by
  instance, so the cross-instance **comparison/drift** view is additive later (see
  Future Work) rather than a schema rewrite.

### 11. App lifecycle & distribution

- Installs via `kirocrew app install`; supports `kirocrew app dev` live reload.
- `defaultEnabled: false`; explicit enable required.
- Declares only the API paths, MCP tools, and events it needs (least privilege).

## Non-functional requirements

- **Security:** credentials never logged/echoed; **per-instance CRUD permissions as
  the outermost write gate** (read on / writes off by default per new instance);
  writable-table allowlist; write audit; least-privilege manifest; connection/
  credential aliases surfaced but never secret values.
- **Correctness:** scoped creates always land in the right scope + update set (tool-
  enforced); untracked-table creates reported, not silently mis-captured.
- **Cost:** crons silent-by-default and no-op when unconfigured.
- **Portability:** spec artifacts follow Kiro CLI `/spec` format.
- **Resilience:** MCP errors structured and non-fatal; provisioner restores context
  even on failure.
- **Verifiability:** builds proven with authored ATF tests + visual evidence.

## Tool surface summary

| Tool | Ops | Lane | Posture |
|---|---|---|---|
| `sn_record` | get, list | API | read |
| `sn_flow` | get, list | API | read |
| `sn_describe_table` | — | API | read |
| `sn_get_atf_results` | — | API | read |
| `sn_whoami` | — | API | read |
| `sn_audit_log` | — | API | read |
| `sn_record` | update, delete | API (Table) | write (opt-in + allowlist) |
| `sn_record` | create | API (provisioner if scoped) | write (opt-in + allowlist) |
| `sn_bulk` | create, update, delete | API (provisioner for create) | write (opt-in + allowlist) |
| `sn_add_worknote` | — | API (Table update) | write (opt-in + allowlist) |
| `sn_run_atf_suite` | — | API | write (executes) |
| _(Flow Designer / spoke wizard / UI test)_ | — | Browser | via platform Playwright |

**Dropped:** `sn_update_set` (superseded by `sn_record` create + the provisioner).

## Out of scope (v1)

- `sn_get_workflow` for Classic Workflows (detect-and-flag only).
- Bidirectional update-set migration/promotion between instances.
- Visual studio-style diff of instance state.
- ServiceNow Store publishing of the ServiceNow-side artifacts.
- **Cross-instance comparison / drift view** (see Future Work) — v1 registers and
  targets multiple instances one-active-at-a-time, but does not yet *compare* them.

## Future Work (deferred — do not lose)

### Cross-instance comparison & drift detection

v1 already registers multiple instances and can read any active one. The next step
is to **compare the same app/artifact across two instances** and surface **drift**
(changed in dev, not promoted to prod). The foundation is in place — instance-tagged
audit entries and per-instance read access — so this is an additive view, not a
rewrite. (Owner note: keep this — it's the feature that turns the activity log into a
comparison tool.)

### Other deferred ideas
- **ATF suite *authoring*** — the agent creates ATF test suites/steps automatically
  after building/testing an application (the original intent), deferred because ATF
  authoring is complex; v1 only executes/reads existing suites. Placeholder for a
  future enhancement.
- `sn_get_workflow` for Classic Workflows (currently detect-and-flag only).
- Update-set promotion/migration between instances.
