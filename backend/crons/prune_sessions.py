"""
Prune saved browser-session history entries older than the configured window
(default 90 days). Removes both the history.jsonl record and the associated
video/screenshot files from disk, freeing storage.

Ships DISABLED — arm it via cron_add when you want retention enforced:

    cron_add(
        name="servicenow/session-retention",
        script="~/.kiro/crew/crons/servicenow_prune_sessions.py:prune_sessions",
        every=86400,            # daily
        enabled=False,          # ship disabled; turn on deliberately
        minimal_context=True,
    )

The thin loader placed at ~/.kiro/crew/crons/servicenow_prune_sessions.py
imports and calls this function; this module is the source of truth.
"""
from __future__ import annotations


def prune_sessions(ctx):
    import json
    import os
    import shutil
    import sys
    import time
    from pathlib import Path

    # Ensure backend is importable
    here = Path(__file__).resolve()
    # Installed at: ~/.kiro/crew/apps/servicenow/backend/crons/prune_sessions.py
    # Or source at: workspace/apps-src/servicenow/backend/crons/prune_sessions.py
    app_root = here.parent.parent.parent  # servicenow/
    if str(app_root) not in sys.path:
        sys.path.insert(0, str(app_root))

    try:
        from backend.mcp_tools.browser_registry import registry_path
    except ImportError as exc:
        ctx.notify(f"Session retention: cannot import browser_registry — {exc}")
        from kiro_crew.cron_script import Report  # type: ignore
        raise Report(f"import error: {exc}")

    retention_days = 90
    cutoff = time.time() - retention_days * 86400
    history_path = registry_path().parent / "history.jsonl"

    if not history_path.exists():
        from kiro_crew.cron_script import Report  # type: ignore
        raise Report("pruned 0 (no history)")

    lines = history_path.read_text(encoding="utf-8").splitlines()
    kept = []
    removed = 0
    bytes_freed = 0

    for line in lines:
        line = line.strip()
        if not line:
            continue
        try:
            entry = json.loads(line)
        except ValueError:
            kept.append(line)
            continue

        # Parse closed_at timestamp
        closed_at_str = entry.get("closed_at", "")
        try:
            from datetime import datetime, timezone
            closed_ts = datetime.fromisoformat(closed_at_str).timestamp()
        except Exception:
            kept.append(line)
            continue

        if closed_ts >= cutoff:
            kept.append(line)
            continue

        # Entry is old — delete associated files.
        def _dir_size(path):
            total = 0
            for root, _dirs, files in os.walk(path):
                for f in files:
                    try:
                        total += os.path.getsize(os.path.join(root, f))
                    except OSError:
                        pass
            return total

        session_dir = entry.get("session_dir")
        if session_dir and os.path.isdir(session_dir):
            # New per-session layout: one rmtree deletes video + screenshots.
            try:
                bytes_freed += _dir_size(session_dir)
                shutil.rmtree(session_dir, ignore_errors=True)
            except OSError:
                pass
        else:
            # Old flat layout: delete the video file and screenshot dir separately.
            video = entry.get("video_path")
            if video and os.path.isfile(video):
                try:
                    bytes_freed += os.path.getsize(video)
                    os.unlink(video)
                except OSError:
                    pass
            screenshot_dir = entry.get("screenshot_dir")
            if screenshot_dir and os.path.isdir(screenshot_dir):
                try:
                    bytes_freed += _dir_size(screenshot_dir)
                    shutil.rmtree(screenshot_dir, ignore_errors=True)
                except OSError:
                    pass

        removed += 1

    # Atomic rewrite of history.jsonl
    tmp = history_path.with_suffix(".tmp")
    tmp.write_text("\n".join(kept) + ("\n" if kept else ""), encoding="utf-8")
    os.replace(tmp, history_path)

    mb = bytes_freed / (1024 * 1024)
    if removed > 0:
        ctx.notify(
            f"Session retention: pruned {removed} session{'s' if removed != 1 else ''} "
            f"older than {retention_days} days ({mb:.1f} MB freed)."
        )

    from kiro_crew.cron_script import Report  # type: ignore
    raise Report(f"pruned {removed}, {mb:.1f} MB freed")
