# Audit-log retention cron

The activity log (`~/.kiro/crew/app-data/servicenow/audit.jsonl`) captures every write,
including redacted request/response payloads. To enforce data-minimization you can prune
entries older than a window (`Config.audit_retention_days`, default **90 days**).

Pruning is **hard delete** (no archive) and **ships DISABLED** — nothing is ever pruned
until you deliberately arm the cron.

## Prune logic

`backend/crons/prune_audit.py:prune_audit(ctx)` reads `audit_retention_days` from config
and calls `AuditService.prune(days)` — atomic (temp-file + `os.replace`), returns the
removed count, notifies only when > 0.

## Arm it (when you want retention enforced)

KiroCrew script crons must live under `~/.kiro/crew/crons/`. Place a thin loader there:

```python
# ~/.kiro/crew/crons/servicenow_prune_audit.py
import sys
sys.path.insert(0, "/Users/<you>/.kiro/crew/apps/servicenow")
from backend.crons.prune_audit import prune_audit  # noqa: F401
```

Then register the cron (disabled by intent — omit/disable until ready):

```
cron_add(
    name="servicenow/audit-retention",
    script="~/.kiro/crew/crons/servicenow_prune_audit.py:prune_audit",
    every=86400,          # daily
    minimal_context=True, # deterministic, no LLM
)
```

To change the window, set `audit_retention_days` in
`~/.kiro/crew/app-data/servicenow/config.json` (0 disables pruning even with the cron on).

> Note: `audit_retention_days` is config-file-only today (no settings UI) — the same
> known gap as `audit_redact_fields`. The 90-day default + ship-disabled cron keep it
> safe out of the box.
