# Audit Retention — Design

_Status: **APPROVED**. 90-day window, hard delete, ship-disabled cron template._

## 1. AuditService.prune()

Add to `backend/domains/audit/service.py`:

```python
def prune(self, retention_days: int) -> int:
    """Hard-delete entries older than retention_days. No-op if <= 0 or no file.
    Returns the count removed. Atomic: write survivors to a temp file, then rename."""
    if retention_days <= 0 or not self._path or not os.path.exists(self._path):
        return 0
    cutoff = self._clock() - retention_days * 86400
    rows = self._read_file()
    keep = [r for r in rows if r.get("timestamp", 0.0) >= cutoff]
    removed = len(rows) - len(keep)
    if removed <= 0:
        return 0
    tmp = self._path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        for r in keep:
            fh.write(json.dumps(r) + "\n")
    os.replace(tmp, self._path)   # atomic rename
    return removed
```
- Uses the existing `_read_file()` (tolerates a torn trailing line).
- `os.replace` is atomic on POSIX → a crash mid-prune leaves either the old or the new
  file intact, never a truncated one.
- CAVEAT (accepted): a concurrent append landing between read and rename would be lost.
  Prune runs on a daily cron off the hot path; the tiny race is acceptable for an
  append-only log and documented. (A future hardening could lock, out of scope.)

## 2. Config

`backend/shared/config.py`:
- `audit_retention_days: int = 90` (field).
- `to_dict` emits it; `from_dict` reads `int(d.get("audit_retention_days", 90))`, tolerant.
- Container already builds AuditService; prune reads days from config at call time (the
  cron passes it), so no extra container wiring needed beyond exposing config.

## 3. Prune entrypoint for the cron (script cron, no LLM)

The manifest `crons` array is `[]` (bundled crons were removed by the user earlier). Ship
the mechanism as a **script cron** — a Python callable under the app, invoked by a cron
the user arms:

- New `backend/crons/prune_audit.py` with `def prune_audit(ctx)`:
  resolves the container, reads `config.audit_retention_days`, calls
  `container.audit.prune(days)`, and `ctx.notify(...)` with the removed count (only when
  > 0, so a no-op run is silent). `raise Report(...)` to keep the job.
- Because KiroCrew script crons must live under `~/.kiro/crew/crons/`, ship a thin
  loader there OR document the `cron_add(script=..., enabled=false)` registration. Since
  the app tree isn't `~/.kiro/crew/crons/`, the shipped artifact is the **prune function
  in the app** + a **README/registration snippet**; the "disabled template" is the
  documented `cron_add` call the user runs (armed only when they choose).

  DECISION: ship `backend/crons/prune_audit.py` in the app (source of truth for the prune
  logic) and document the exact `cron_add` in the app README + a `crons/README.md`, with
  `enabled:false` intent = the user runs it when ready. (Avoids re-adding a bundled
  manifest cron the user removed, while still "shipping the template".)

## 4. No UI in this spec
Retention window is config-only (`audit_retention_days`), same as `audit_redact_fields` —
flagged as the recurring unsettable-field follow-on, not built here.

## Design Decisions
- **DDR1** Hard delete, atomic temp+rename. No archive file (user chose true minimization).
- **DDR2** Prune is cron-driven, never on the write hot path.
- **DDR3** Default 90 days, but safety is the cron shipping unarmed — 0 is an explicit off.
- **DDR4** Script cron (deterministic, zero-token) not an LLM cron — pruning needs no reasoning.

## Test Plan
- prune(): entries older than cutoff removed, newer kept, returns count; `<=0` days no-op;
  empty/missing file no-op; atomicity (temp file gone after, log valid JSONL).
- config round-trip of audit_retention_days (default 90, tolerant of absent key).
