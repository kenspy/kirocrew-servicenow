# Audit Retention — Tasks

_Status: **IMPLEMENTED** (both trees; 11 audit tests pass incl 3 new prune tests). Remaining: AR-T5.2 user arms the cron + live verify._

## AR-T1 — AuditService.prune()
- [x] **T1.1** `prune(retention_days)` — no-op if <=0 / no file; cutoff = clock - days*86400; keeps timestamp >= cutoff; atomic temp-write + os.replace; returns removed count. Verified: old removed / recent kept / no-op / valid JSONL / no .tmp left.

## AR-T2 — Config
- [x] **T2.1** `Config.audit_retention_days: int = 90`; to_dict emits; from_dict int-coerced + absent-tolerant. Round-trip verified.

## AR-T3 — Prune cron entrypoint
- [x] **T3.1** `backend/crons/prune_audit.py:prune_audit(ctx)` — reads config days, calls audit.prune, notifies count when >0, raise Report.
- [x] **T3.2** `backend/crons/README.md` documents the disabled-by-intent registration (thin loader under ~/.kiro/crew/crons/ + cron_add snippet). App-README pointer still TODO under the top-level README task.

## AR-T4 — Tests
- [x] **T4.1** 3 prune tests added (removes-old/keeps-recent, no-op disabled/missing, valid-JSONL-no-tmp) + fixed a brittle pre-existing redaction assertion (was substring-matching '123' against the timestamp-bearing line). All 11 audit tests pass via scratch runner.

## AR-T5 — Sync + verify
- [x] **T5.1** Applied to BOTH trees; compile + smoke-test green.
- [ ] **T5.2** (user) arm the cron when desired; verify a prune run removes only entries older than 90d and reports the count.

## Notes
- Hard delete, atomic temp+rename (DDR1). Cron-driven off the hot path (DDR2). Ship-disabled = safe (DDR3). Script cron, zero-token (DDR4).
- Follow-on (flagged): settings UI for audit_retention_days (+ audit_redact_fields) — the recurring config-only unsettable-field gap.
- Accepted race: a concurrent append between prune's read and rename could be lost (documented; acceptable for a daily off-hot-path prune).
