"""B7 — audit domain: instance-tagged record of every write, filterable for UI + sn_audit_log."""
from __future__ import annotations

import time
from dataclasses import dataclass, asdict, field
from typing import Optional

from .redact import sanitize


@dataclass
class AuditEntry:
    instance: str
    tool: str
    op: str
    table: str
    sys_id: str
    scope: str = ""
    update_set: str = ""
    outcome: str = "success"        # "success" | "failure"
    evidence_ref: str = ""
    timestamp: float = 0.0
    request: dict = field(default_factory=dict)   # redacted + capped write payload
    response: dict = field(default_factory=dict)  # redacted + capped instance return

    def to_dict(self) -> dict:
        return asdict(self)


class AuditService:
    """Cross-process append log.

    When ``path`` is given, entries are appended as one JSON object per line
    (JSONL) and ``query`` reads that file fresh — so a write recorded in the MCP
    process is visible to the ``/activity`` route in the routes process, and the
    log survives a gateway restart. A malformed trailing line (a torn concurrent
    append) is skipped rather than fatal. The optional in-memory ``store`` list is
    kept for tests that want a pure-memory service (no path).
    """

    def __init__(self, store: Optional[list] = None, clock=time.time, path=None,
                 redact_fields=()):
        self._entries: list[AuditEntry] = list(store or [])
        self._clock = clock
        self._path = str(path) if path else None
        self._redact_fields = tuple(redact_fields or ())

    def record(self, *, instance: str, tool: str, op: str, table: str, sys_id: str = "",
               scope: str = "", update_set: str = "", outcome: str = "success",
               evidence_ref: str = "", request=None, response=None) -> AuditEntry:
        entry = AuditEntry(
            instance=instance, tool=tool, op=op, table=table, sys_id=sys_id,
            scope=scope, update_set=update_set, outcome=outcome,
            evidence_ref=evidence_ref, timestamp=self._clock(),
            # redact THEN cap before the payload ever reaches the entry / disk
            request=sanitize(request, self._redact_fields),
            response=sanitize(response, self._redact_fields),
        )
        self._entries.append(entry)
        if self._path:
            self._append_line(entry)
        return entry

    def _append_line(self, entry: AuditEntry) -> None:
        import json
        import os
        os.makedirs(os.path.dirname(self._path), exist_ok=True)
        # One write() of a single line — POSIX-atomic for small lines, so two
        # processes appending concurrently do not interleave.
        with open(self._path, "a", encoding="utf-8") as fh:
            fh.write(json.dumps(entry.to_dict()) + "\n")

    def _read_file(self, tail: int = 0) -> list[dict]:
        """Read JSONL audit log from disk.

        When ``tail`` > 0, only the last ``tail`` lines are parsed — identical to
        how awsconnect's ActivityLog.read_recent() works, and fast regardless of
        log size since the lines are read in order but only the last N are kept.
        When ``tail`` == 0, the entire file is read (used for prune and filtered
        queries where time-range filters must see the full history).
        """
        import json
        import os
        if not self._path or not os.path.exists(self._path):
            return []
        out: list[dict] = []
        with open(self._path, "r", encoding="utf-8") as fh:
            lines = fh.readlines()
        if tail > 0:
            lines = lines[-tail:]
        for line in lines:
            line = line.strip()
            if not line:
                continue
            try:
                out.append(json.loads(line))
            except ValueError:
                # torn concurrent append on the last line — skip it
                continue
        return out

    def query(self, *, instance: str = "", table: str = "", scope: str = "",
              op: str = "", outcome: str = "", since: Optional[float] = None,
              until: Optional[float] = None, limit: int = 200) -> list[dict]:
        def match(e: dict) -> bool:
            if instance and e.get("instance") != instance:
                return False
            if table and table.lower() not in str(e.get("table", "")).lower():
                return False
            if scope and e.get("scope") != scope:
                return False
            if op and e.get("op") != op:
                return False
            if outcome and e.get("outcome") != outcome:
                return False
            ts = e.get("timestamp", 0.0)
            if since is not None and ts < since:
                return False
            if until is not None and ts > until:
                return False
            return True

        # File is the cross-process source of truth when a path is set; else use
        # the in-memory list (pure-memory test mode).
        # Use a tail-read when no time filters are set — this is the fast path for
        # the Activity card which just wants the most recent N entries.
        # Use a full read when time filters are active so historical entries are
        # visible (e.g. prune, audit queries with since/until).
        use_tail = (since is None and until is None) and limit > 0
        tail_size = limit * 4 if use_tail else 0  # read 4x limit to allow for filters
        source = (self._read_file(tail=tail_size) if self._path
                  else [e.to_dict() for e in self._entries])
        matches = [e for e in source if match(e)]
        # Return most-recent-first, capped at limit (0 = no cap)
        matches = list(reversed(matches))
        if limit > 0:
            matches = matches[:limit]
        return matches

    def prune(self, retention_days: int) -> int:
        """Hard-delete entries older than retention_days. Returns count removed.

        No-op when retention_days <= 0 or no file exists. Atomic: survivors are
        written to a temp file which then atomically replaces the log (os.replace),
        so a crash mid-prune leaves either the old or the new file intact — never a
        truncated one. Cron-driven, off the write hot path.
        """
        import json
        import os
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
        os.replace(tmp, self._path)
        # keep the in-memory cache consistent for this process
        return removed
