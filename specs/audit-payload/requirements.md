# Audit Payload — Requirements

_Capture the write payload (and response) on each audit entry so the user can click a
row in the Activity log and see exactly what the agent wrote. Status: **APPROVED**
(scope + redaction decided with the user)._

## Motivation

The Activity log records THAT a write happened (op/table/sys_id/outcome/timestamp) but
not WHAT was written. Clicking a row to see the payload turns the log from "a change
occurred" into "here is exactly the change" — verification (did the agent write what I
approved?), debugging (a failed write's payload + error), and reproducibility (the
payload is the diff). High value given every write is agent-driven.

## Decisions (locked)

- **Scope:** capture **request + response** — the data the agent sent AND what the
  instance stored/returned (sys_id, saved fields).
- **Redaction:** a **user-definable denylist** of field names to mask, applied on top of
  a **built-in default sensitive set** that is ALWAYS redacted.

## Acceptance Criteria

### AP1 — Payload captured on each write
- **AC1.1** `AuditEntry` gains a `request` (dict) and `response` (dict) field.
- **AC1.2** `RecordsService` passes the write data as `request` and the instance's
  returned record as `response` at each `audit.record(...)` call (create/update/delete,
  and per-item for bulk). A failed write records `request` + the error, empty `response`.

### AP2 — Redaction is a HARD requirement (log is plaintext JSONL)
- **AC2.1** Before an entry is persisted, both `request` and `response` are redacted:
  any key matching the redaction set (case-insensitive, substring match on the field
  name) has its value replaced with a sentinel (e.g. `"***redacted***"`).
- **AC2.2** A **built-in default set** is ALWAYS applied even with no user config:
  `password`, `passwd`, `secret`, `client_secret`, `token`, `refresh_token`,
  `access_token`, `api_key`, `apikey`, `authorization`, `private_key`.
- **AC2.3** A **user-defined list** (`Config.audit_redact_fields`) is MERGED on top of the
  default set — the user can add PII columns (e.g. `ssn`, `dob`, `phone`, custom fields).
- **AC2.4** Redaction is applied recursively to nested dicts/lists.
- **AC2.5** The connection-alias / never-log-secrets discipline is preserved — no raw
  secret value ever reaches the JSONL file.

### AP3 — Size cap
- **AC3.1** Each of `request`/`response` is capped (e.g. serialized length ≤ N KB); beyond
  the cap the value is truncated with a `"…(truncated)"` marker so the file stays bounded
  (matters for bulk writes).

### AP4 — Clickable detail in the UI
- **AC4.1** An Activity-log row is clickable/expandable to show the redacted request +
  response (and error, if any) — the summary row is unchanged; detail is on demand.
- **AC4.2** Fail-soft: a row with no captured payload (older entries) still renders; the
  detail view shows "no payload captured".

### AP5 — Backward compatibility
- **AC5.1** Entries written before this change (no `request`/`response` keys) load and
  render without error (missing → empty/absent detail).

## Non-Goals
- No settings UI to EDIT `audit_redact_fields` in this spec (config-only for now; noted
  as a follow-on so it is not a silent unsettable field — see OQ).
- No replay/re-apply of a captured payload (view only).
- No change to the write gate or the doc-output surfaces.

## Open Questions (resolve in Design)
- **OQ1** Size cap value N (default proposal: 8 KB per request/response).
- **OQ2** Settings UI for `audit_redact_fields` — defer to a follow-on, but flag the gap
  (config-only editing) rather than pretend it is user-facing.
