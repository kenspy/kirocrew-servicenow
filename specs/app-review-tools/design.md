# app-review-tools — Design

Status: PHASE 2 (Design) — awaiting approval before Tasks.
Traces: R1 sn_update_set(get), R2 sn_app(get), R3 read-only, R4 grants, R5 surfaces.

## Resolved open questions (from Requirements)

- **DQ1 — payload cap for `sn_update_set(get)` rows:** 16 KB per row (2× the 8 KB
  audit cap). Update `payload` XML is legitimately larger than an audit entry, and
  review needs enough to read a business rule / script include. Still bounded, still
  redact-then-cap. Reuses `domains/audit/redact.py:sanitize(obj, extra, limit_bytes)`.
- **DQ2 — default page size:** 50 child/artifact rows per call, override via `limit`,
  with `offset` for the next page. Mirrors the existing list semantics.
- **DQ3 — assistant grants:** `servicenow-assistant` does NOT get these tools. It is a
  coordinator that delegates; review is the architect/security/gatekeeper job. Keeps
  the coordinator's read surface minimal (unchanged posture).

## Architecture — fits the existing shape

Both tools are READS on the active instance, so they follow the `sn_record` read
pattern exactly: `check_read(active_instance)` → `ServiceNowClient.list/get` → shape
the result. New domain package `backend/domains/review/` with one `ReviewService`,
wired in `container.py` like the others (gets `config` + `client`).

No writes, no provisioner, no audit record (audit tracks WRITES; these are reads,
consistent with how `sn_record` get/list are not audited).

### Data model facts (ServiceNow) the design relies on
- Update sets: local `sys_update_set`, retrieved/vendor `sys_remote_update_set`.
- Captured updates: `sys_update_xml`, linked by `update_set` (sys_id ref);
  useful fields: `name`, `type`, `target_name`, `payload` (XML), `sys_updated_on/by`.
- App: `sys_app` (fields `name`, `scope`, `version`, `vendor`, `short_description`).
- Scope membership: `sys_metadata.sys_scope` = the app's sys_id; `sys_class_name`
  gives the artifact type; every app artifact has a `sys_metadata` row.

## R1 — `sn_update_set(get)`

`ReviewService.get_update_set(identifier, *, offset=0, limit=50) -> dict`

1. `check_read(active)`.
2. Resolve `identifier` to a set: if it looks like a 32-char sys_id, use directly;
   else treat as name and `client.list("sys_update_set", query=f"name={identifier}")`
   then `sys_remote_update_set` if not found. **>1 match → return
   `{"ambiguous": [{sys_id,name,table}...]}`, do NOT guess (AC1.1).**
3. Read the header row from whichever table matched (AC1.2/AC1.3).
4. `client.list("sys_update_xml", query=f"update_set={sys_id}", limit=limit,
   offset=offset)` for children (AC1.5 paging).
5. Each child → `{name, type, target_name, target_sys_id,
   payload: sanitize(payload, extra=config.audit_redact_fields, limit_bytes=16384)}`
   (AC1.4 redact-then-cap).
6. Return `{update_set: {...header...}, updates: [...], page: {offset, limit,
   returned, more: bool}}`.

No `list` variant (AC1.6).

## R2 — `sn_app(get)`

`ReviewService.get_app(identifier, *, offset=0, limit=50) -> dict`

1. `check_read(active)`.
2. Resolve `identifier`: 32-char sys_id → `sys_app` get; else scope string →
   `client.list("sys_app", query=f"scope={identifier}")` (AC2.1). Not found →
   `{"not_found": identifier}`; ambiguous → candidates, no guess.
3. Header = the `sys_app` record (name, scope, version, vendor, short_description) (AC2.2).
4. Inventory: `client.list("sys_metadata", query=f"sys_scope={app_sys_id}",
   fields=["sys_id","sys_class_name","sys_name","sys_updated_on","sys_updated_by"],
   limit=limit, offset=offset)`.
5. Group rows by `sys_class_name` → `{ "<type>": {count, rows:[{name,sys_id,
   updated_on,updated_by}...]} }` (AC2.3). **No artifact bodies** — drill in via
   existing `sn_record(get)` (AC2.4/AC2.5).
6. Return `{app: {...header...}, inventory: {<type>: {...}}, page: {offset, limit,
   returned, more}}`.

## Registry / MCP wiring

`backend/mcp_tools/registry.py`:
- Add `TOOLS["sn_update_set"]` and `TOOLS["sn_app"]` with real JSON-Schema `input`
  (get-only; `identifier` required, `offset`/`limit` optional ints) — real
  properties, NOT x-shape (the marshalling lesson).
- `dispatch`: `sn_update_set` → `c.review().get_update_set(...)`;
  `sn_app` → `c.review().get_app(...)`.
- `container.py`: add `review()` returning a `ReviewService(config, client)`.

## R4 — Agent grants

Add `@core/sn_update_set` and `@core/sn_app` to the `allowedTools` (and confirm the
existing `mcpServers.core` block already carries them — it's a wildcard on the server,
so tool-list is server-side; only `allowedTools` needs the two refs) of:
`servicenow-architect`, `servicenow-security`, `servicenow-gatekeeper`.
NOT `servicenow-assistant` (DQ3), NOT admin/developer/kb/tester.

## R5 — Surfaces

- **App-details page** (`backend/routes.py` `/agents` or the tool inventory the page
  reads): both tools appear in the read-tool list. Confirm where the page sources the
  tool list in Design-to-Tasks; if it's derived from the registry, no UI edit needed.
- **Steering**: extend `steering/servicenow-review.md` (or the architect's steering)
  with the decision rule: delivered/exported app → `sn_update_set(get)`; live installed
  app → `sn_app(get)` then `sn_record(get)` to drill in.

## Testing

- `domains/review/test_review.py` with a fake client: update-set get (local + remote +
  ambiguous + paging), payload redaction (a secret in an update payload is redacted,
  and never survives a truncated preview — the distinctive-value assertion, not a
  substring against a timestamp), app get (scope + sys_id + not_found + grouping + paging).
- Registry dispatch test: `sn_update_set`/`sn_app` route to ReviewService; inputSchema
  has real properties.

## Non-goals (unchanged)

No list tool, no inline bodies in sn_app, no export/convert, no cross-instance, no writes.

## Approval

- [ ] Design approved → proceed to Tasks
