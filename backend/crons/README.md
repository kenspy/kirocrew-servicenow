# Retention crons

Two daily script crons keep the app's local evidence bounded. Both are declared in
`app.json` `crons`, so Kiro Crew registers them when the app is enabled and they show
on the Schedule page. Nothing needs to be installed by hand.

| Cron | Entry point | What it removes |
|---|---|---|
| `[ServiceNow] Audit Log Retention (90 days)` | `backend/crons/prune_audit.py:prune_audit` | Activity-log entries older than `audit_retention_days` |
| `[ServiceNow] Session Recording Retention (90 days)` | `backend/crons/prune_sessions.py:prune_sessions` | Browser-session evidence folders (video, screenshots) older than the window |

The script paths are relative to the app; Kiro Crew resolves them against the
installed app and rejects any path outside it. Each script adds the app root to
`sys.path` itself, so it runs from wherever the app is installed.

## Audit log

The activity log (`~/.kiro/crew/app-data/servicenow/audit.jsonl`) captures every write,
including redacted request/response payloads. `prune_audit(ctx)` reads
`audit_retention_days` from config (default **90**) and calls `AuditService.prune(days)`:
a hard delete, written atomically (temp file + `os.replace`). It notifies only when it
removed something.

To change the window, set `audit_retention_days` in
`~/.kiro/crew/app-data/servicenow/config.json`; `0` disables pruning.

> `audit_retention_days` is config-file only today (no settings UI), the same known gap
> as `audit_redact_fields`.

## Turning them off

Pause either job on Kiro Crew's Schedule page.
