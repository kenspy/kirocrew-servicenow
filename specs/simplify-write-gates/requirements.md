# Simplify Write Gates — Requirements

_Collapse the three-gate write model to per-instance CRUD + the assistant's
every-write-approval rule. Status: **APPROVED** (drop decided with the user)._

## Motivation

The app enforces writes through THREE gates (`shared/permissions.py:check_write`):
1. **Per-instance CRUD** — `instance.permissions.allows(op)` (read/create/update/delete).
2. **Global `write_mode_on`** — a single app-wide master switch (default False).
3. **`writable_tables` allowlist** — explicit per-table opt-in (empty = block all).

Gates 2 and 3 are **legacy**: they were the original safety model, predating the
per-op CRUD permissions that were added later (multi-instance + per-op CRUD promoted to
v1 after the initial design). Re-examined, they are redundant or harmful:

- **`write_mode_on` is redundant.** Per-instance CRUD flags already express every
  posture it can: "write nowhere" = all instances writes-off; "this instance read-only"
  = that instance's create/update/delete off. It is a coarser duplicate.
- **`writable_tables` is the wrong granularity.** A portal or custom scoped app touches
  10+ tables the user cannot enumerate upfront; the allowlist can even block the agent
  from writing its OWN app's tables — fighting the app's core purpose.
- **Both are footguns:** enforced but with NO UI or API to set them, so they silently
  block writes the user already authorized per-instance.

The meaningful safety boundaries are covered without them: per-instance CRUD (is this
instance writable for this op?), the prod=read-only posture, and the assistant's
every-write-user-approval rule.

## Decisions (locked)

- **DROP** `write_mode_on` (gate 2).
- **DROP** `writable_tables` (gate 3).
- **KEEP** per-instance CRUD permissions (gate 1) as the sole mechanical write gate.
- **KEEP** the assistant's every-write-approval behavior (human okays each mutation).
- **NO denylist** in this change (deferred; can be added later as a block-a-few list if
  table-level protection is ever wanted — opposite polarity to the dropped allowlist).

## Acceptance Criteria

### SW1 — write path gated only by per-instance CRUD
- **AC1.1** `check_write` raises `PermissionDenied` only when the active instance's per-op
  permission for the op is false. No `write_mode`/`allowlist` gate remains.
- **AC1.2** A write to any table succeeds when the instance grants that op (subject to the
  create-via-provisioner routing for scoped tables, unchanged).

### SW2 — config fields removed cleanly
- **AC2.1** `Config` no longer has `write_mode_on` or `writable_tables`.
- **AC2.2** `to_dict`/`from_dict` drop them; a legacy config.json carrying them loads
  without error (fields ignored, not fatal).
- **AC2.3** `is_writable_table` removed.

### SW3 — status surfaces updated
- **AC3.1** `/status` and `/instances/status` no longer report `write_mode_on`/
  `writable_tables`. Any UI reading them tolerates their absence.

### SW4 — errors/tests updated
- **AC4.1** The `PermissionDenied` `gate` values reduce to `instance` (write) and `read`;
  `write_mode` and `allowlist` gate paths removed.
- **AC4.2** All backend tests updated and green (no test asserts the dropped gates).

### SW5 — steering/docs updated
- **AC5.1** `servicenow-creation`/`servicenow-review` and any agent prompt referencing a
  writable-table allowlist or global write mode are updated to the per-instance-CRUD +
  approval model. (The KB agent/steering mention `kb_knowledge` on the allowlist — reword
  to per-instance CRUD.)

## Non-Goals
- No change to per-instance CRUD, the provisioner/Table-API routing, prod-read-only, or
  the every-write-approval rule.
- No denylist (deferred).
- No new settings UI (the gates that needed one are being removed).
