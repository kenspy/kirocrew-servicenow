"""Audit-log retention prune (script-cron entrypoint, zero LLM tokens).

Declared in app.json `crons` as `backend/crons/prune_audit.py:prune_audit`; Kiro Crew
registers it when the app is enabled. See backend/crons/README.md.
"""
from __future__ import annotations


def prune_audit(ctx):
    # The cron loads this file by path; make the app root importable.
    import sys
    from pathlib import Path

    app_root = str(Path(__file__).resolve().parent.parent.parent)
    if app_root not in sys.path:
        sys.path.insert(0, app_root)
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
