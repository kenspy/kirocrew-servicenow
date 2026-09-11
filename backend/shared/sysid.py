"""A2 — sys_id validation and ServiceNow encoded-query helpers.

ServiceNow sys_ids are 32-char lowercase hex. Update-set and scope targets MUST be
sys_ids (never names), so callers validate here rather than guessing.
"""
from __future__ import annotations

import re
from typing import Iterable

_SYSID_RE = re.compile(r"^[0-9a-f]{32}$")


def is_sysid(value: object) -> bool:
    """True iff *value* is a 32-char lowercase-hex ServiceNow sys_id."""
    return isinstance(value, str) and bool(_SYSID_RE.match(value))


def require_sysid(value: object, *, field: str = "sys_id") -> str:
    """Return *value* if it is a sys_id, else raise ValueError naming *field*.

    Does not echo the offending value verbatim beyond a short prefix, so a stray
    secret passed by mistake is not fully logged.
    """
    if is_sysid(value):
        return value  # type: ignore[return-value]
    shown = (value[:8] + "…") if isinstance(value, str) and len(value) > 8 else repr(value)
    raise ValueError(f"{field} must be a 32-char hex sys_id, got {shown}")


# --- encoded-query helpers -------------------------------------------------
# ServiceNow encoded queries join field^operatorvalue clauses with '^'.
# Callers build them here instead of hand-concatenating, so escaping is uniform.

def eq(field: str, value: str) -> str:
    """field=value clause."""
    return f"{field}={value}"


def and_(*clauses: str) -> str:
    """Join clauses with logical AND ('^')."""
    return "^".join(c for c in clauses if c)


def or_(*clauses: str) -> str:
    """Join clauses with logical OR ('^OR')."""
    return "^OR".join(c for c in clauses if c)


def in_(field: str, values: Iterable[str]) -> str:
    """field IN (v1,v2,...) clause."""
    joined = ",".join(values)
    return f"{field}IN{joined}"
