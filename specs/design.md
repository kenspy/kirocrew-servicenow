# ServiceNow Developer — Design

Design for the app whose requirements are in `./requirements.md`. It satisfies those
requirements with a **domain-based** backend, a reusable `shared/` layer, a
feature-based UI, and a ServiceNow-side provisioner artifact.

## 1. Architecture overview

A single installable Kiro Crew App bundling five surfaces:

1. **MCP server** — the agent's ServiceNow tools (`sn_*`).
2. **Backend** — Python loaded into the gateway; domain services + HTTP routes for
   the UI.
3. **UI** — dashboard page: activity log, connection/safety status, instance switcher.
4. **Skill + steering** — the spec-driven, two-lane dev workflow and platform doctrine.
5. **Crons** — platform review + agile-story worknotes.
6. **Provisioner artifact** — a ServiceNow-side importable update set (global scope)
   that performs scoped record creation.

### Request flow (one path through the layers)

```
Agent → MCP tool (mcp/server.py)
      → domain tool binding (backend/domains/<domain>/tools.py)
      → domain service (backend/domains/<domain>/service.py)
      → shared layer (shared/permissions.py gate → shared/servicenow/client.py)
      → ServiceNow REST  (Table API for read/update/delete)
                          (Scripted REST provisioner for scoped create)
      ← structured result → audit write (domains/audit) → tool result to agent
```

The UI takes the same domain services via `backend/domains/<domain>/routes.py`, so
tool and UI share one implementation.

## 2. Folder structure (domain-based + reusable shared)

```
backend/
  routes.py                     # register_routes → mounts each domain's routes
  domains/
    instances/  {service,routes,models}.py
    records/    {service,tools}.py
    flows/      {service,tools}.py
    provisioner/{service,client}.py
    audit/      {service,routes,models}.py
    review/     service.py
    worknotes/  service.py
  shared/
    servicenow/ {client,auth,errors}.py
    permissions.py              # the three-gate write check
    sysid.py                    # 32-char hex validation, encoded-query helpers
    config.py                   # instance list, active instance, allowlist
mcp/
  server.py                     # MCP registrations → domains/*/tools.py
skills/
  servicenow-developer/SKILL.md
steering/
  servicenow-creation.md  servicenow-discovery.md  servicenow-review.md
  servicenow-integrations.md  servicenow-modifications.md
ui/
  src/
    features/{activity-log,connection-status,instance-switcher}/
    shared/                     # tables, filters, status pills
provisioner/                    # ServiceNow-side artifact (importable update set + resource scripts + docs)
specs/
  requirements.md  design.md  tasks.md
```

**Rules:** a domain owns one capability end-to-end; domains depend on `shared/`,
never on each other's internals; MCP tools and HTTP routes are thin adapters over
domain services. The `provisioner/` top-level folder is the *instance-side* artifact
(runs on ServiceNow); `domains/provisioner/` is the *backend caller* that invokes it.

## 3. Shared layer

### 3.1 `shared/servicenow/client.py` — Table API client
- One `ServiceNowClient` bound to the **active instance**. Methods: `get`, `list`
  (encoded query + fields + limit), `insert`, `update`, `delete`, `post` (for
  invoking the provisioner Scripted REST endpoint).
- Injects the auth header from `auth.py`; on `401` refreshes once and retries.
- Limit defaults to 100; rejects unbounded scans; reports truncation.

### 3.2 `shared/servicenow/auth.py` — token handling
- **OAuth 2.0** (client_id/secret + refresh_token) against `/oauth_token.do`;
  caches the access token with expiry; refreshes transparently.
- **Basic** fallback when OAuth creds absent.
- Never logs or echoes secrets; errors reference the failing step, not the value.

### 3.3 `shared/servicenow/errors.py`
- Structured error types (`AuthError`, `PermissionDenied`, `NotTracked`,
  `ProvisionerMissing`, `ScopeError`), each non-fatal to the turn and secret-free.

### 3.4 `shared/permissions.py` — the three-gate write check
```
def check_write(instance, op, table, config):
    # Gate 1: the active instance's per-op permission
    if not instance.permissions[op]:            # op ∈ {create,update,delete}
        raise PermissionDenied(gate="instance", op=op, instance=instance.name)
    # Gate 2: global write mode
    if not config.write_mode_on:
        raise PermissionDenied(gate="write_mode")
    # Gate 3: writable-table allowlist (empty = block all)
    if table not in config.writable_tables:
        raise PermissionDenied(gate="allowlist", table=table)
```
Reads gate only on `instance.permissions["read"]`.

### 3.5 `shared/sysid.py`
- `is_sysid(s)` → `^[0-9a-f]{32}$`; `require_sysid()` raises on non-match.
- Encoded-query builders so callers never hand-concatenate.

### 3.6 `shared/config.py`
- Instance list (name, url, auth ref, `permissions{read,create,update,delete}`),
  the active-instance pointer, global write mode, writable-table allowlist.
- New instance defaults: `read=true`, `create/update/delete=false`.

## 4. Domain designs

### 4.1 `instances`
- CRUD over the registered-instance list; set-active; edit per-op permissions.
- `models.py`: `Instance{name,url,auth,permissions}`; `routes.py` backs the UI
  switcher + status panel; `service.py` resolves the active instance for every tool.

### 4.2 `records` — `sn_record`, `sn_bulk`
- `op: get|list` → `client` read (after read-gate).
- `op: update|delete` → `client` Table API (after `check_write`).
- `op: create` → **routes to `domains/provisioner`** when the target table is scoped;
  a raw-Table-API scoped create is refused (`ScopeError` pointing at the provisioner).
- `sn_bulk` validates each item's op through the same gates; bulk creates hand the
  whole batch to the provisioner (one server transaction).
- `sn_add_worknote` = an `update` to the journal field; needs `update` permission.

### 4.3 `flows` — `sn_flow`
- `op: list` → cheap index over `sys_hub_flow` (sys_id, name, scope, active, trigger,
  step count).
- `op: get` → assemble the graph: root + `sys_hub_trigger_instance` +
  ordered `sys_hub_action_instance` (→ action type) + subflows recursed to `depth`
  (max 3, cycle-guarded) + flow-logic containers + per-action I/O + connection
  **aliases only**. Action tiers: spoke/OOB + logic read fully; custom scripts read
  with `unresolved[]` fallback; Classic Workflows (`wf_workflow`) detected and
  flagged. `format ∈ {tree,flat,summary}`; over-limit → `truncated`.
- Never reads credential/secret fields on `sys_connection`.

### 4.4 `provisioner` (backend caller) — scoped creation
- `client.py`: POSTs a payload `{records:[{table,data}], scope_sysid?, update_set_sysid?}`
  to the ServiceNow-side Scripted REST endpoint; validates sys_ids via `shared/sysid`.
- `service.py`: called by `records` for scoped creates; parses the provisioner's
  per-record result (created sys_id, resolved scope, resolved update set, or error),
  performs **verify-after-op** (re-query each created record, confirm `sys_scope` +
  `sys_updated_on`), and returns a structured result the audit domain records.
- If `sn_whoami` reports the provisioner absent → refuse scoped create with install
  guidance (`ProvisionerMissing`).

### 4.5 `audit`
- Appends an instance-tagged entry per write: `{instance, tool, op, table, sys_id,
  scope, update_set, timestamp, outcome, evidence_ref?}`. Local app storage.
- `routes.py` serves the activity-log UI (filter by instance/table/scope/op/outcome/
  time). `sn_audit_log` reads this same store (not instance-gated).

### 4.6 `review` (cron)
- Runs the platform/integration review against the active instance: open/uncommitted
  update sets, recent ATF pass rate, coding-standard lint (hardcoded sys_ids, missing
  error handling, `gs.log` in scoped apps), business-rule/ACL sanity. Silent when
  clean; grouped summary when not. No-op if unconfigured.

### 4.7 `worknotes` (cron)
- Reviews pending stories (`rm_story`/`rm_scrum_task`), suggests/generates integration
  work notes; writing requires the story table on the allowlist + `update` permission.

## 5. ServiceNow-side provisioner artifact (`provisioner/`)

- A **global-scope** Scripted REST API delivered as an **importable update set**
  (developer imports once). Contents: the API definition + resource scripts + a README.
- Each resource body: validate payload → `gs.setCurrentApplicationId(<SCOPE_ID sys_id>)`
  (and set the update set if provided) → loop `GlideRecord(table).insert()` in one
  transaction → restore prior context (even on error) → return per-record results
  (sys_id, scope, update set, error).
- Proven constraints (from the reference project): **one API, many resources**
  (3–7 components per resource, ~50KB script limit); **SCOPE_ID is a sys_id**;
  **ES12 enabled** per resource (`sys_es_latest_script`); **verify-after-op** on the
  caller side; short table names.

## 6. Skill (`skills/servicenow-developer`)

- Drives the Kiro `/spec` phased flow (Requirements → Design → Tasks) for ServiceNow
  changes, one phase at a time with approval gates.
- Reads project steering first; enumerates every artifact a change creates/manages
  with its scope + capture target.
- Encodes the **two-lane decision**: API lane for reads + record writes (creates via
  provisioner); browser lane for Flow Designer / spoke wizard / UI-only steps and for
  test/verify with screenshot-GIF evidence.
- SSO instances: attach to the user's logged-in browser (`browser-auth`).

## 7. Steering (bundled, auto-loaded)

Ported from the reference project's proven doctrine, stripped of project-specific ids:
- `servicenow-creation.md` — **create-via-provisioner / update-via-Table-API split**,
  scope rules, the provisioner constraints, verify-after-op.
- `servicenow-modifications.md` — update-set discipline + mandatory capture, safe
  modification patterns.
- `servicenow-discovery.md` — query patterns for inspecting an instance.
- `servicenow-review.md` — the review checklists.
- `servicenow-integrations.md` — spoke / `SNC.ScriptableOrderGuide` recipes.

## 8. Manifest (`app.json`) — least privilege

```jsonc
{
  "name": "servicenow-developer",
  "displayName": "ServiceNow Developer",
  "defaultEnabled": false,
  "permissions": {
    "api": ["/api/apps/servicenow-developer", "/api/apps/servicenow-developer/*",
            "/api/chat", "/api/chat/*"],
    "events": ["slots", "notification"],
    "mcpTools": ["cron_add","cron_list","send_message","learn_add"],
    "storage": true, "network": true, "cron": true
  },
  "ui": { "pages": [{ "route": "/servicenow-developer", "label": "ServiceNow Developer", "icon": "Workflow" }] },
  "backend": { "routes": "backend.routes:register_routes" },
  "skills": ["skills/servicenow-developer"],
  "crons": [ /* review (daily), worknotes (daily) — disabled until configured, silent */ ]
}
```
The `sn_*` tools are exposed by the app's **own MCP server** (`mcp/server.py`), not
via `permissions.mcpTools` (which grants *platform* tools the backend/crons call).

## 9. Cron SOPs

- **review** — `cron_expr` daily; GET app state, no-op if unconfigured; run the four
  checks against the active instance; notify only on findings.
- **worknotes** — daily; list pending stories on the active instance; draft worknotes;
  write only if permitted (allowlist + `update`); notify with a summary.
Both `persistent_session:false`, `silent:true`, `enabled:false` until configured.

## 10. Testing strategy

- **ATF (ServiceNow-side)** — v1 **executes existing** suites (`sn_run_atf_suite`) and
  reads results (`sn_get_atf_results`); it does NOT author suites. ATF *authoring* is a
  deferred enhancement (see requirements Future Work).
- **Backend unit tests** — `shared/permissions.py` (all three gates, per-op),
  `shared/sysid.py`, `auth.py` refresh path, `records` create-routing (scoped →
  provisioner, raw scoped create refused), `flows` graph assembly + cycle guard +
  Classic-Workflow detection, `provisioner` verify-after-op + context-restore-on-error.
- **UI** — activity-log filtering, instance switch, read-disabled status rendering.
- **Evidence** — build steps verified with screenshot/GIF; failures reported with
  evidence, never claimed as success.

## 11. Error handling & resilience

- Every tool returns a structured result; errors are `errors.py` types, non-fatal to
  the turn, secret-free.
- Provisioner restores instance context even on failure; partial bulk results reported
  per-item.
- `read`-disabled instance → clear "read disabled" (not an auth error).
- Untracked-table create → reported as not-captured, not silently mis-scoped.

## 12. Requirements traceability

| Requirement | Design section |
|---|---|
| §1 multi-instance + per-op perms | 3.4, 3.6, 4.1 |
| §2 read tools | 4.2, 4.3, 3.1 |
| §3 write tools + three gates | 3.4, 4.2 |
| §4 provisioner | 4.4, 5 |
| §5 skill | 6 |
| §6 browser/SSO | 6 |
| §7 test/verify | 10 |
| §8 steering | 7 |
| §9 crons | 4.6, 4.7, 9 |
| §10 activity-log UI | 4.5, folder `ui/` |
| §11 lifecycle | 8 |
