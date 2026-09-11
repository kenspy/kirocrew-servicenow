"""Audit-log retention prune (script-cron entrypoint, zero LLM tokens).

Deletes activity-log entries older than the configured window
(Config.audit_retention_days, default 90). Hard delete, atomic. Ships DISABLED —
the user arms it via cron_add when they want retention enforced (see crons/README.md).

Registration (run when you want it armed):
    cron_add(
        name="servicenow/audit-retention",
        script="~/.kiro/crew/crons/servicenow_prune_audit.py:prune_audit",
        every=86400,            # daily
        enabled=false,          # ship disabled; turn on deliberately
        minimal_context=true,
    )
The thin loader placed at ~/.kiro/crew/crons/servicenow_prune_audit.py imports and
calls this function; this module is the source of truth for the prune logic.
"""
from __future__ import annotations


def prune_audit(ctx):
    # Import lazily so this module is importable without the app env for docs/tests.
    from backend.container import get_container
    c = get_container()
    days = getattr(c.config, "audit_retention_days", 90)
    removed = c.audit.prune(days)
    if removed > 0:
        ctx.notify(f"Audit retention: pruned {removed} entr{'y' if removed == 1 else 'ies'} older than {days} days.")
    # keep the job scheduled; silent when nothing was pruned
    from kiro_crew.cron_script import Report  # type: ignore
    raise Report(f"pruned {removed}")
