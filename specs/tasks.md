# ServiceNow Developer — Tasks

Ordered, incremental build checklist for the app specified in `./requirements.md` and
`./design.md`. Bottom-up: shared layer → domains → adapters (MCP/routes) → UI →
ServiceNow-side artifact → skill/steering → crons → package. Each task is one focused,
verifiable step and references the requirement(s) it implements.

Conventions: Python backend under `backend/`, tests co-located as `test_*.py` run with
`pytest`; UI under `ui/` (Vite build). A task is "done" only when its verification
passes.

## Phase A — Shared layer (foundation)

- [x] **A1. Config model** — `shared/config.py`: instance list, active-instance
  pointer, per-instance `permissions{read,create,update,delete}` (new-instance
  defaults read=on/writes=off), global write mode, writable-table allowlist. Load/save
  to app storage.
  - _Verify:_ unit tests for defaults, active-instance resolution, allowlist empty=block.
  - _Requirements: 1, 3_

- [x] **A2. sys_id + query helpers** — `shared/sysid.py`: `is_sysid`/`require_sysid`
  (`^[0-9a-f]{32}$`), encoded-query builders.
  - _Verify:_ tests for valid/invalid sys_ids, query escaping.
  - _Requirements: 3a, 4_

- [x] **A3. Auth** — `shared/servicenow/auth.py`: OAuth token fetch/cache/refresh
  against `/oauth_token.do`; Basic fallback; never log secrets.
  - _Verify:_ tests for token-refresh-on-expiry, OAuth→Basic fallback, no-secret errors
    (mock HTTP).
  - _Requirements: 1_

- [x] **A4. Errors** — `shared/servicenow/errors.py`: `AuthError`, `PermissionDenied`
  (with `gate`), `NotTracked`, `ProvisionerMissing`, `ScopeError`.
  - _Verify:_ tests asserting each is secret-free and carries its diagnostic fields.
  - _Requirements: 1, 3, 4_

- [x] **A5. Table API client** — `shared/servicenow/client.py`: `get/list/insert/
  update/delete/post` bound to the active instance; 401→refresh→retry-once; limit
  default 100; reject unbounded; report truncation.
  - _Verify:_ tests (mock HTTP) for retry-once, limit cap, truncation flag.
  - _Requirements: 1, 2, 3_

- [x] **A6. Three-gate permission check** — `shared/permissions.py`: `check_write`
  (instance per-op → write mode → allowlist) and a read gate.
  - _Verify:_ tests for every gate independently and in order, per-op (create/update/
    delete), read gate.
  - _Requirements: 3_

## Phase B — Domains

- [x] **B1. instances domain** — `domains/instances/{service,models,routes}.py`:
  register/edit/list instances, set active, edit per-op permissions.
  - _Verify:_ tests for set-active, permission edits; route smoke test.
  - _Requirements: 1_

- [x] **B2. records domain (reads)** — `domains/records/service.py`: `get`, `list`
  behind the read gate via the client.
  - _Verify:_ tests for read-gate refusal, limit, field selection.
  - _Requirements: 2_

- [x] **B3. flows domain** — `domains/flows/service.py`: `list` index; `get` graph
  assembly (trigger + ordered actions + subflow recursion depth≤3 cycle-guarded +
  logic containers + I/O + connection aliases only), action tiers with `unresolved[]`,
  Classic-Workflow detect-and-flag, `format`, `truncated`. Never read secret fields.
  - _Verify:_ tests with fixture flow graphs: ordering, cycle guard, alias-not-secret,
    Classic-Workflow flag, truncation.
  - _Requirements: 2_

- [x] **B4. provisioner caller** — `domains/provisioner/{client,service}.py`: POST
  payload to the Scripted REST endpoint; parse per-record results; **verify-after-op**
  (re-query, confirm `sys_scope`+`sys_updated_on`); `ProvisionerMissing` when absent.
  - _Verify:_ tests (mock endpoint) for verify-after-op, missing-provisioner refusal,
    per-record error parsing.
  - _Requirements: 3, 4_

- [x] **B5. records domain (writes)** — add `create/update/delete` behind `check_write`;
  **create of a scoped table routes to B4**; raw-Table-API scoped create refused
  (`ScopeError`). `sn_bulk` per-item gating; bulk creates → provisioner batch.
  - _Verify:_ tests for scoped-create routing, raw scoped-create refusal, update/delete
    via Table API, per-item bulk gating.
  - _Requirements: 3, 3a, 4_

- [x] **B6. add_worknote** — `domains/records/service.py`: journal-field update needing
  `update` permission.
  - _Verify:_ test that it needs `update` and appends to the journal field.
  - _Requirements: 3_

- [x] **B7. audit domain** — `domains/audit/{service,models,routes}.py`: append
  instance-tagged entries on every write; filterable read for UI + `sn_audit_log`.
  - _Verify:_ tests for entry shape (instance/tool/op/table/sys_id/scope/update_set/
    outcome), filtering.
  - _Requirements: 3, 10_

- [x] **B8. atf reads** — `domains/records` or a small `atf` helper: `sn_describe_table`
  (reports update-set tracking), `sn_get_atf_results`.
  - _Verify:_ tests (mock) for tracking flag + ATF result parsing.
  - _Requirements: 2_

## Phase C — Adapters

- [x] **C1. MCP server** — `mcp/server.py`: register `sn_record`, `sn_bulk`, `sn_flow`,
  `sn_add_worknote`, `sn_describe_table`, `sn_get_atf_results`, `sn_run_atf_suite`,
  `sn_whoami` (reports active-instance CRUD perms + provisioner-installed + read-disabled
  handling), `sn_audit_log`. Each binds to a domain service.
  - _Verify:_ MCP tools/list shows all tools; a get/list round-trip against a mock
    instance; `sn_whoami` reports perms + provisioner state.
  - _Requirements: 1, 2, 3, 4_

- [x] **C2. Backend routes** — `backend/routes.py` + per-domain `routes.py`: mount
  instances + audit routes under `/api/apps/servicenow-developer/*`.
  - _Verify:_ route smoke tests; app-scope allowlist respected.
  - _Requirements: 10, 11_

## Phase D — UI (feature-based)

- [x] **D1. Connection/status + instance switcher** —
  `ui/src/features/{connection-status,instance-switcher}`: active instance, CRUD perms,
  write mode, allowlist, provisioner-installed; switch active instance.
  - _Verify:_ renders read-disabled clearly; switching changes active instance.
  - _Requirements: 1, 10_

- [x] **D2. Activity log** — `ui/src/features/activity-log` + `ui/src/shared` (table,
  filters, status pills): instance-tagged entries, filter by instance/table/scope/op/
  outcome/time, evidence link.
  - _Verify:_ filtering works; entries show scope + update set + outcome.
  - _Requirements: 10_

- [x] **D3. UI build wiring** — `ui/` Vite build; `kirocrew app dev` live reload.
  - _Verify:_ `npm run build` succeeds; page mounts as the app tab.
  - _Requirements: 10, 11_

## Phase E — ServiceNow-side provisioner artifact

- [x] **E1. Provisioner update set** — `provisioner/`: global-scope Scripted REST API +
  resource scripts that validate payload → `gs.setCurrentApplicationId(<SCOPE_ID>)`
  (+ update set) → loop inserts in one transaction → restore context on error → return
  per-record results. One-API-many-resources (3–7 components, ~50KB), ES12 enabled,
  short table names. Include a README + exportable update-set XML.
  - _Verify:_ import into a PDI; create a scoped record via the caller (B4); confirm it
    lands in the correct scope + update set (`verify-after-op` passes); ATF or manual
    check that context is restored on a forced error.
  - _Requirements: 4_

## Phase F — Skill, steering, crons, package

- [x] **F1. Skill** — `skills/servicenow-developer/SKILL.md`: phased `/spec` flow,
  steering-first, artifact enumeration, two-lane decision, SSO attach.
  - _Verify:_ skill loads; a dry-run drives Requirements→Design→Tasks with approval
    gates and picks API vs browser lane correctly on a sample task.
  - _Requirements: 5, 6_

- [x] **F2. Steering** — `steering/servicenow-*.md` ported from the reference project,
  ids stripped: creation (provisioner split), modifications (update-set discipline),
  discovery, review, integrations.
  - _Verify:_ files auto-load (resources glob); creation steering states the
    create-via-provisioner rule.
  - _Requirements: 7, 8_

- [x] **F3. Crons** — `app.json` `crons`: review (daily) + worknotes (daily), both
  disabled-until-configured, silent, `persistent_session:false`.
  - _Verify:_ `cron_list` shows them disabled; review no-ops when unconfigured;
    worknotes writes only with allowlist + `update`.
  - _Requirements: 9_

- [x] **F4. Manifest + install** — finalize `app.json` (least-privilege permissions,
  ui page, backend routes, skills, crons); `kirocrew app install`.
  - _Verify:_ `kirocrew app install` succeeds; app enables; MCP tools appear; UI page
    mounts.
  - _Requirements: 11_

- [ ] **F5. End-to-end verification** — configure a dev PDI (full CRUD) + a read-only
  instance; run a small "create a scoped script include" build through the skill;
  confirm provisioner routing, audit entry, activity-log render, and read-only refusal
  on the other instance; capture screenshot evidence.
  - _Verify:_ scoped record created in correct scope/update set; audit + UI show it;
    read-only instance refuses the write; evidence embedded.
  - _Requirements: 1, 3, 4, 7, 10_

## Notes

- Tests run with `pytest` (co-located `test_*.py`); UI builds with Vite. Set up the
  test harness in A1 if not already present.
- ATF *authoring* is deferred (see requirements Future Work) — v1 verification uses
  flow execution, existing-suite runs via `sn_run_atf_suite`, and screenshot/GIF
  evidence. Do not build an ATF-authoring capability here.
- Multi-instance is v1; cross-instance comparison/drift is deferred (see requirements
  Future Work) — do not implement it here.
