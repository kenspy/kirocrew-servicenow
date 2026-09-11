# Audit Retention — Requirements

_Configurable retention for the activity/audit log: prune entries older than a window,
for data-minimization / security. Mechanism: a KiroCrew cron (user-agreed). Status:
**DRAFT** — two policy decisions open (see Open Questions)._

## Motivation

The activity log (`~/.kiro/crew/app-data/servicenow/audit.jsonl`) grows unbounded and
retains every write payload indefinitely. The user wants to cap retention — delete
activities older than a configurable period "for security purposes" (data minimization:
don't keep captured request/response payloads longer than needed).

## Tension to respect (called out, not resolved silently)

An audit log's security value often argues for LONGER retention (forensics, "who changed
what months ago"), while data-minimization argues for SHORTER. Auto-deletion is
destructive and irreversible. So retention must be a DELIBERATE, configurable policy —
never an aggressive default — and the design should consider export-before-delete.

## Acceptance Criteria

### AR1 — Configurable retention window
- **AC1.1** `Config.audit_retention_days: int` (default **90**). This is the value used WHEN a prune runs; safety comes from the cron shipping disabled (AR3), not from the window.
- **AC1.2** Round-trips in `to_dict`/`from_dict`, tolerant if absent (defaults to 90).

### AR2 — Prune mechanism (cron)
- **AC2.1** A prune operation removes audit entries whose `timestamp` is older than
  `now - retention_days*86400`, rewriting `audit.jsonl` atomically (write temp, rename).
- **AC2.2** Exposed as an `AuditService.prune(retention_days)` method returning a count of
  removed entries; disabled (no-op) when `retention_days <= 0`.
- **AC2.3** Driven by a KiroCrew cron the user arms (per the agreed mechanism) — NOT
  prune-on-every-write (avoids rewriting the file on the hot path).

### AR3 — Safe by default
- **AC3.1** The app never prunes unless the user ENABLES the shipped retention cron
  (`enabled:false` by default). `audit_retention_days <= 0` is also an explicit disable
  (prune is a no-op), so setting 0 stops pruning even with the cron on.
- **AC3.2** Pruning is atomic (temp-file + rename) so a crash mid-prune cannot corrupt or
  truncate the log.

### AR4 — Visibility
- **AC4.1** The prune run reports how many entries it removed (cron notify / return value),
  so deletion is never silent.

## Non-Goals
- No settings UI to edit `audit_retention_days` in this spec (config-only, same shape as
  `audit_redact_fields` — flagged as the recurring unsettable-field follow-on).
- No per-instance or per-table retention policy (single global window for v1).
- No automatic archive/export destination (see OQ2 — decide hard-delete vs export-first).

## Resolved Decisions
- **Window:** `audit_retention_days` default **90**; the ship-disabled cron means nothing prunes until armed, so 90 is safe as the value-when-run.
- **Delete posture:** **hard delete** (true data-minimization; no archive file).
- **Cron:** ship a **disabled** retention cron template (`enabled:false`) the user turns on — nothing prunes unless deliberately armed.
