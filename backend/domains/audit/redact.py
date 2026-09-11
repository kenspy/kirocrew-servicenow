"""Audit payload sanitization — redaction + size cap.

Applied to request/response payloads BEFORE they are persisted to the plaintext
audit JSONL, so a secret value never reaches disk (even in a truncated preview).
"""
from __future__ import annotations

import json

# Always-redacted field-name fragments (case-insensitive substring match).
# The user's Config.audit_redact_fields is MERGED on top of this — it can only
# ADD fields, never remove a built-in one.
_DEFAULT_SENSITIVE = (
    "password", "passwd", "secret", "client_secret", "token",
    "refresh_token", "access_token", "api_key", "apikey",
    "authorization", "private_key",
)

REDACTED = "***redacted***"


def redact(value, extra_fields=()):
    """Recursively replace values whose KEY matches a sensitive fragment.

    Match is case-insensitive substring on the field name, so ``client_secret``,
    ``u_password`` and ``Authorization`` all match. Applies to nested dicts/lists.
    """
    deny = tuple(f.lower() for f in (_DEFAULT_SENSITIVE + tuple(extra_fields or ())))

    def _r(v):
        if isinstance(v, dict):
            return {
                k: (REDACTED if any(d in str(k).lower() for d in deny) else _r(val))
                for k, val in v.items()
            }
        if isinstance(v, list):
            return [_r(x) for x in v]
        return v

    return _r(value)


def cap(obj, limit_bytes: int = 8192):
    """Bound a payload's serialized size; over the limit, return a truncated marker."""
    try:
        s = json.dumps(obj, default=str)
    except (TypeError, ValueError):
        s = str(obj)
    if len(s) <= limit_bytes:
        return obj
    return {"_truncated": True, "preview": s[:limit_bytes] + "…(truncated)"}


def sanitize(obj, extra_fields=(), limit_bytes: int = 8192):
    """Redact THEN cap — the order matters: a secret must never survive into a
    truncated preview, so redaction runs first."""
    if obj is None:
        return {}
    return cap(redact(obj, extra_fields), limit_bytes)
