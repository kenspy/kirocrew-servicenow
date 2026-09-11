# Simplify Write Gates — Tasks

_Status: **IMPLEMENTED** (installed + source in sync; core logic smoke-tested). Remaining: user resync+restart+verify (SW-T7.2/3). pytest suite not runnable in shell — core logic verified by direct import instead._

## SW-T1 — permissions.py
- [x] **T1.1** `check_write` collapsed to the single per-op instance gate.
- [x] **T1.2** Module docstring updated (writes pass ONE gate).

## SW-T2 — config.py
- [x] **T2.1** Removed `write_mode_on` / `writable_tables` fields.
- [x] **T2.2** Removed `is_writable_table()`.
- [x] **T2.3** `to_dict` no longer emits the two keys.
- [x] **T2.4** `from_dict` ignores legacy keys (verified: legacy config loads, attrs gone).

## SW-T3 — status surfaces
- [x] **T3.1** `/status` drops the two keys.
- [x] **T3.2** container status dict drops the two keys.

## SW-T4 — errors.py
- [x] **T4.1** `PermissionDenied.gate` comment → `instance | read`.

## SW-T5 — tests
- [x] **T5.1** Updated test_permissions / test_config / test_records / test_server / test_errors — dropped-gate setup/asserts removed, per-instance gate + legacy-tolerance tests added.
- [~] **T5.2** pytest not importable in this shell; instead compiled all modules + ran a direct-import functional smoke test (single-gate allow/deny + legacy-config load) — all pass. Full suite unrun (caveat).

## SW-T6 — steering / prompts reword
- [x] **T6.1** kb agent + steering: allowlist → per-instance CRUD.
- [x] **T6.2** assistant agent + steering: dropped allowlist/write-mode from write-gate text.
- [x] **T6.3** admin prompt + skill SKILL.md + app.json configuration text reworded.

## SW-T7 — sync + load
- [x] **T7.1** All edits applied to BOTH installed and source trees (parity verified).
- [ ] **T7.2** User resync + gateway restart. ← next
- [ ] **T7.3** Verify: create on `incident` (PDI, CRUD all-true) succeeds end-to-end; `/status` no longer shows the two fields; existing PDI config still loads.

## Notes
- Pure simplification — removes two of three write gates. Per-instance CRUD + every-write-approval remain.
- Unblocks the parked write tests (#5 create incident, #3 KB write) once loaded.
- No denylist (deferred, DDW3).
