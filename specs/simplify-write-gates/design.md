# Simplify Write Gates — Design

_Status: **APPROVED**. Mostly removal; touches the permission core + status surfaces._

## 1. `shared/permissions.py` — `check_write` collapses to one gate

```python
def check_write(config: Config, instance: Instance, op: str, table: str) -> None:
    """Raise PermissionDenied unless the instance grants this write op."""
    if op not in _WRITE_OPS:
        raise ValueError(f"check_write expects a write op, got '{op}'")
    if not instance.permissions.allows(op):
        raise PermissionDenied(gate="instance", op=op, table=table, instance=instance.name)
```
- Remove the Gate 2 (`config.write_mode_on`) and Gate 3 (`is_writable_table`) blocks.
- `config` stays in the signature (call sites pass it; scoped-create routing elsewhere
  still reads config) — minimal churn, no call-site edits forced.
- Update the module docstring: writes pass ONE gate (per-op instance permission); reads
  pass the read permission.

## 2. `shared/config.py` — drop the two fields + helper

- Remove `write_mode_on: bool = False` and `writable_tables: list[str] = field(...)`.
- Remove `is_writable_table()`.
- `to_dict`: stop emitting `write_mode_on`/`writable_tables`.
- `from_dict`: **tolerate** a legacy config carrying them — ignore extra keys rather than
  passing them to the constructor (AC2.2). Ensure construction filters to known fields.

## 3. `backend/routes.py` + `backend/container.py` — status surfaces

- `/status` (routes.py ~49–50) and the container status dict (container.py ~275–276):
  remove the `write_mode_on` / `writable_tables` entries.
- No route SET those (there was no setter), so nothing else to remove.

## 4. `shared/servicenow/errors.py` — gate values

- `PermissionDenied.gate` docstring/enum comment reduces to `instance | read` (drop
  `write_mode`, `allowlist`). The class still accepts a string; just update the doc and
  any place that constructed the removed values.

## 5. Tests

- `shared/test_permissions.py`, `shared/test_config.py`, `domains/records/test_records.py`,
  `mcp_tools/test_server.py`, `shared/servicenow/test_errors.py`: remove
  `write_mode`/`writable_tables`/`allowlist` setup and assertions; keep the per-instance
  CRUD gate tests. Re-run with bundled python3.12 (has pytest via the app's venv path if
  available; otherwise note untested per the container-fix caveat).

## 6. Steering / agent prompts

- `steering/servicenow-kb.md` and `agents/servicenow-kb.json`: reword "writable-table
  allowlist (kb_knowledge)" → "the active instance's per-op CRUD permissions".
- `steering/servicenow-assistant.md` + `agents/servicenow-assistant.json` write-gate
  text: drop any allowlist/write-mode mention; the gate is per-instance CRUD + approval.
- `steering/servicenow-creation.md` / `servicenow-review.md`: same reword if they cite
  the allowlist or global write mode.

## Design Decisions
- **DDW1** Keep `config` param in `check_write` signature to avoid churning every call
  site; only the gate logic changes.
- **DDW2** `from_dict` must ignore unknown keys so an existing on-disk config.json (which
  DOES carry the two fields today) still loads after the fields are removed.
- **DDW3** No denylist now; if added later it is a new optional `blocked_tables` checked
  as a 2nd gate — opposite polarity, default empty = allow all.
- **DDW4** Net effect immediately unblocks the write tests (#5, #3-write): PDI per-instance
  CRUD is already all-true, and with gates 2/3 gone the write proceeds (Table API for the
  global `incident`/`kb_knowledge` tables).
