# app-review-tools — Tasks

Status: IMPLEMENTED (T1–T6 done, 13/13 tests pass, both trees synced).
Remaining: T7.3 live out-of-band probe + T7.4 gateway restart (user-side).
Every code/task edit is synced to BOTH trees (installed + apps-src) immediately.

## T1 — ReviewService (new domain)
- [x] T1.1 Create `backend/domains/review/__init__.py` + `service.py` with
      `ReviewService(config, client)`.
- [x] T1.2 `get_update_set(...)`: check_read; resolve sys_id-or-name across both set
      tables; ambiguous → candidates; header; paged `sys_update_xml`; per-row sanitize
      (16KB). (R1)
- [x] T1.3 `get_app(...)`: check_read; resolve scope-or-sys_id; not_found/ambiguous;
      paged `sys_metadata`; grouped by `sys_class_name`, NO bodies. (R2)

## T2 — Container wiring
- [x] T2.1 `container.py`: `review()` → `ReviewService(config, client)`.

## T3 — Registry / MCP
- [x] T3.1 `registry.py` TOOLS: `sn_update_set` + `sn_app`, get-only, real input DSL
      (identifier str; offset/limit int?) → `_shape_to_schema` emits real properties.
- [x] T3.2 `dispatch`: routes to `c.review().get_update_set/get_app`.

## T4 — Agent grants (R4)
- [x] T4.1 `@core/sn_update_set` + `@core/sn_app` added to architect, security, gatekeeper.
- [x] T4.2 Verified NOT on assistant/admin/developer/kb/tester (mismatches: 0).

## T5 — Surfaces (R5)
- [x] T5.1 App-details page is registry/allowedTools-derived (routes.py:237 reads
      allowedTools; no hardcoded tool list in ui/src) → NO UI edit needed; the two
      tools surface automatically once configs load.
- [x] T5.2 `steering/servicenow-review.md` extended with the "Reviewing a whole
      application" decision rule (delivered→sn_update_set, installed→sn_app+sn_record).

## T6 — Tests
- [x] T6.1 `domains/review/test_review.py` — 10 tests incl. distinctive-secret
      redaction (absent from payload + serialized preview), paging more-flag,
      local/remote/ambiguous/not_found, app grouping/sys_id/not_found, read gate.
- [x] T6.2 `mcp_tools/test_registry_review.py` — 3 tests: declared, real properties,
      dispatch routing.
- [x] T6.3 Ran via scratch runner: 13 passed, 0 failed; changed modules compile.

## T7 — Sync + verify
- [x] T7.1 All touched files cp'd to apps-src; tree parity confirmed (diff: same).
- [x] T7.2 py_compile clean, no duplicate keys.
- [ ] T7.3 Out-of-band live probe (scratch runner driving the MCP server): tools/list
      shows sn_update_set + sn_app; sn_app(get) on x_acme_snapcomms and sn_update_set(get)
      return shaped results. (do after restart, against live PDI)
- [ ] T7.4 USER: gateway restart + fresh session to mount the new tools.

## Out of scope (carried from Requirements/Design)
No list tool, no inline bodies in sn_app, no export/convert, no cross-instance, no writes.

## Approval
- [ ] Tasks approved → begin implementation at T1
