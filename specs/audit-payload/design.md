# Audit Payload — Design

_Status: **APPROVED**. Request+response capture with a redaction denylist. Small,
localized to the audit domain + records call sites + a UI expand._

## 1. Redaction helper (`domains/audit/redact.py` or in service.py)

```python
_DEFAULT_SENSITIVE = ("password", "passwd", "secret", "client_secret", "token",
                      "refresh_token", "access_token", "api_key", "apikey",
                      "authorization", "private_key")
REDACTED = "***redacted***"

def redact(value, extra_fields=()):  # recursive
    deny = tuple(f.lower() for f in (_DEFAULT_SENSITIVE + tuple(extra_fields)))
    def _r(v):
        if isinstance(v, dict):
            return {k: (REDACTED if any(d in k.lower() for d in deny) else _r(val))
                    for k, val in v.items()}
        if isinstance(v, list):
            return [_r(x) for x in v]
        return v
    return _r(value)
```
- **Case-insensitive substring** match on the field name (so `client_secret`, `u_password`, `Authorization` all match). Recursive into nested dicts/lists (AC2.4).
- Built-in set ALWAYS applied; the user's `audit_redact_fields` merged on top (AC2.2/2.3).

## 2. Size cap
```python
def cap(obj, limit_bytes=8192):  # OQ1 default 8 KB
    s = json.dumps(obj, default=str)
    if len(s) <= limit_bytes:
        return obj
    return {"_truncated": True, "preview": s[:limit_bytes] + "…(truncated)"}
```
Applied to each of request/response AFTER redaction.

## 3. AuditEntry + AuditService
- `AuditEntry` gains `request: dict = field(default_factory=dict)` and
  `response: dict = field(default_factory=dict)`. `to_dict` includes them.
- `AuditService.record(...)` gains `request=None, response=None` kwargs; it applies
  `cap(redact(x, self._redact_fields))` to each before storing. The service is
  constructed with `redact_fields` (from `Config.audit_redact_fields`).
- File-backed read (`_read_file`) already returns raw dicts; entries missing
  request/response just come back without those keys → UI treats as empty (AC5.1).

## 4. Config
- `Config.audit_redact_fields: list[str] = field(default_factory=list)` — user additions
  merged with the built-in default set (never replaces it).
- `to_dict`/`from_dict` round-trip it; `from_dict` tolerant if absent.
- Container passes it: `AuditService(path=_STORE/"audit.jsonl", redact_fields=config.audit_redact_fields)`.

## 5. RecordsService call sites (data already in hand)
- **create (scoped)**: `request={"table":table,"data":data}`, `response=r`.
- **create (global)**: `request=data`, `response=rec`.
- **update**: `request=data`, `response=rec`.
- **delete**: `request={"sys_id":sys_id}`, `response={}` (nothing returned).
- **bulk**: per-item `request`/`response` on each recorded entry.
- **failure path**: `request` set, `response={"error": <message>}`, `outcome="failure"`.

## 6. UI — clickable detail
- `features/activity-log`: make a row expandable (click → disclosure) showing pretty-
  printed redacted `request` and `response` (+ error). Summary row unchanged.
- Fail-soft: no payload → "no payload captured" (AC4.2). Reuses the existing fetch.

## Design Decisions
- **DDA1** Redaction BEFORE persist and BEFORE cap — a secret must never touch disk even
  in a truncated preview.
- **DDA2** Built-in default set is non-removable; user list only ADDS. Safe by default.
- **DDA3** Substring (not exact) field match — catches prefixed/custom columns like
  `u_api_key`. Accept occasional over-redaction as the safe trade.
- **DDA4** `audit_redact_fields` is config-only for now (no settings UI). Flagged as a
  follow-on so it is not a silent unsettable field (the write_mode/allowlist lesson).

## Test Plan
- redact(): nested dict/list, case-insensitive, built-in + extra field, non-sensitive
  values pass through.
- cap(): over-limit truncates with marker; under-limit unchanged.
- record() with request/response → file line carries redacted+capped payload; a
  `client_secret` value is `***redacted***` on disk.
- from_dict tolerant of an entry with no request/response.
