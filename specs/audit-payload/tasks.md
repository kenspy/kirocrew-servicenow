# Audit Payload — Tasks

_Status: **BACKEND COMPLETE + TESTED; UI implemented (needs build).** AP-T1–T6 done: redact/cap, entry fields, config, call sites, UI expand row, tests (16 backend tests pass in shell). Remaining: AP-T7 — UI Vite rebuild + copy into installed ui/dist/, then user resync+restart+live verify._

## AP-T1 — Redaction + cap helpers
- [x] **T1.1** `redact(value, extra_fields=())` — recursive, case-insensitive substring, built-in `_DEFAULT_SENSITIVE` always applied + extra merged, sentinel `***redacted***`. In `domains/audit/redact.py`.
- [x] **T1.2** `cap(obj, limit_bytes=8192)` + `sanitize()` wrapper (redact THEN cap). Functionally verified: nested/list, case-insensitive, extra fields, cap truncation, redact-before-cap (no secret in truncated preview), None→{}.

## AP-T2 — AuditEntry + AuditService
- [x] **T2.1** `AuditEntry` gained `request`/`response` dict fields (default empty); included in `to_dict`.
- [x] **T2.2** `AuditService.__init__` gained `redact_fields`; `record(...)` gained `request`/`response`, applies `sanitize()` (redact→cap) before store.
- [x] **T2.3** Verified redact-before-persist: a `client_secret` + user `ssn` in the payload are `***redacted***` ON DISK; response body preserved; no-payload record → `{}`.

## AP-T3 — Config
- [x] **T3.1** `Config.audit_redact_fields: list[str]` added; `to_dict`/`from_dict` round-trip, tolerant if absent (verified).
- [x] **T3.2** `container.py` passes `redact_fields=self.config.audit_redact_fields` into AuditService.

## AP-T4 — RecordsService call sites
- [x] **T4.1** Added `request`/`response` at create (scoped `{table,data}`/r; global data/rec), update (data/rec), delete (`{sys_id}`/{}). Payloads flow through sanitize() in record().
- [~] **T4.2** Failure path: scoped-create already records outcome=failure with response=r (r carries the error). Table-API create/update/delete surface exceptions up the stack (no try/except at these sites today), so a failed Table-API write raises rather than recording a failure row — matches current behavior; adding failure-row capture there is a separate enhancement.
- **GAP FOUND (pre-existing, out of scope):** `bulk()` does NOT call `audit.record` per item at all — bulk writes are unaudited entirely, independent of payloads. Flag for a follow-on (audit-bulk); this spec only adds payloads to the single-op sites that already audit.

## AP-T5 — UI clickable detail
- [x] **T5.1** `ActivityLog.tsx`: rows now clickable (▸/▾), expand to a detail row with pretty-printed redacted `request` + `response` (+ sys_id, redaction note); fail-soft "No payload captured" for entries without payloads; open row resets on filter reload. Entry interface extended with request/response. Transpiles cleanly (esbuild). Installed + source synced.
- [x] **T5.2** (refinement, user request) Payloads render in a `PayloadViewer` — dependency-free line-numbered gutter + soft-wrap (no horizontal scroll) + toolbar (search-highlight/filter, Expand/Collapse, line count, 12-line preview). No editor lib (esbuild-externals build can't npm-install CodeMirror; user agreed to the lightweight custom viewer). Bundle 29.6→31.4KB, transpiles clean, rebuilt dist + synced both trees.
  - **CAVEAT:** the Activity log renders from the built `ui/dist/index.mjs`, NOT the .tsx source (see project note ui_dist_served_path). This change needs a Vite rebuild + copy into the installed `ui/dist/` (or `kirocrew app dev` for live-from-source) — a plain resync does NOT rebuild the bundle. Vite build can't run in this shell (SDK not on public npm); build is a user-side step.

## AP-T6 — Tests
- [x] **T6.1** Added `test_redact.py` (8 tests: built-in/case-insensitive-substring/nested/extra-fields/extra-doesn't-remove-builtin/cap under+over/redact-before-cap/None) and extended `test_audit.py` (payload captured+queryable, redacted-on-disk with user field, no-payload-defaults-empty) + `test_config.py` (audit_redact_fields round-trip).
- [x] **T6.2** Ran redact (8) + audit (8) directly (pytest unavailable in shell) — ALL PASS. test_config additions compile but import pytest at module top so weren't executed here; they run under the real test runner (consistent suite-wide pytest caveat).

## AP-T7 — Sync + verify
- [x] **T7.1** Applied to BOTH trees; JSON valid, modules compile, backend tests pass.
- [x] **T7.1b** UI bundle REBUILT via esbuild (App.tsx → dist/index.mjs ~29KB; new "No payload captured" marker confirmed present) and copied into BOTH installed + source ui/dist/.
- [ ] **T7.2** User: gateway restart to serve the rebuilt bundle + load backend payload capture. ← next
- [ ] **T7.3** Verify: a real write on PDI → Activity log row expands to show redacted request+response; a sensitive field shows the sentinel; log still cross-process + persistent.

## Notes / Open
- OQ1 size cap default = 8 KB (adjust if bulk payloads need more).
- OQ2 settings UI for `audit_redact_fields` — DEFERRED follow-on; config-only for now (flagged, not silent).
- Builds directly on the file-backed AuditService from output-surfaces (already shipped).
