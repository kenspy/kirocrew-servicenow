# Output Surfaces — Tasks

_Status: **PART B IMPLEMENTED + LOADED; PART A doc-card path DEFERRED.** OS-T3 verified-failed (delegated sub-agent fs_write does not surface a parent-chat card; KB drafts still inline) — user deferred the parent-turn fallback. OS-T6 (Activity log populate/persist) outcome not yet reported. Tool grants + steering + file-backed audit all in place._

## Part A — Doc cards (#1)

## OS-T1 — Grant output tools
- [x] **T1.1** Added `fs_write` + `@kirocrew-core/artifact_save|update|get|list` to allowedTools of architect, kb, developer, assistant (JSON validated).

## OS-T2 — Output steering
- [x] **T2.1** Created `steering/servicenow-output.md` (auto-included): quick draft → fs_write under app-data/servicenow/docs/; deliverable → artifact_save; write/save, don't paste inline; naming + dir-create.
- [~] **T2.2** Steering carries the rule (auto-included for all agents); explicit per-prompt pointer deferred — the auto-included steering covers it. Add a pointer line only if the verification pass shows agents ignoring it.

## OS-T3 — Verify sub-agent card path (AC1.3)
- [x] **T3.1** VERIFIED (test #3, post-resync): a spawned agent's fs_write does NOT surface a clickable card in the parent chat — KB drafts still render inline despite the tool grant + servicenow-output steering. Confirms the AC1.3 risk (delegated file-write doesn't produce a parent-chat card).
- [ ] **T3.2** DEFERRED by user ("that's fine for now"). Fix when resumed: the assistant folds the sub-agent's returned doc content into an `fs_write`/`artifact_save` in the PARENT turn so the card renders; update servicenow-output steering to direct delegated docs through the parent. Tool grants + steering already in place — only the parent-turn write path remains.

## Part B — Audit log (#2)

## OS-T4 — File-backed AuditService
- [x] **T4.1** `AuditService(path=...)` appends JSONL; `query` reads the file fresh, skips malformed trailing line, applies filters.
- [x] **T4.2** In-memory cache kept; file is cross-process source of truth when path set.
- [x] **T4.3** Added file-backed round-trip (cross-instance visibility), malformed-line tolerance, and persistence tests. Smoke-tested green via direct run (pytest unavailable in shell).

## OS-T5 — Wire the store in Container
- [x] **T5.1** `container.py` → `AuditService(path=_STORE / "audit.jsonl")`. Both processes resolve the same _STORE. **This is the bug fix.**

## OS-T6 — Verify
- [ ] **T6.1** Write on PDI via assistant→developer → Activity log UI shows the row (cross-process). ← runtime
- [ ] **T6.2** Restart gateway → row persists. ← runtime
- [ ] **T6.3** Empty state still calm. ← runtime

## OS-T7 — Sync + load
- [x] **T7.1** All edits applied to BOTH trees; JSON validated, modules compile, audit logic smoke-tested.
- [x] **T7.2** User resynced + restarted the gateway; roster/tools loaded, verification pass run (tests 1–6).

## Notes
- Reuses `_STORE` (app-data, resync-safe) for both `docs/` and `audit.jsonl`.
- B is the real bug fix: the store was designed ("persisted-via-store") but never wired.
- No write-gate or doc-content change; no new UI panel.
