# Agent Roster v2 — Tasks

_Status: **IMPLEMENTED + LOADED + VERIFIED (routing).** All changes confirmed on disk
(installed + source): kb present, knowledge gone from files+manifest, security reframed,
architect explain-mode, assistant routing updated. Verified live in tests 1–6 (fresh
session after resync/restart). Remaining: TR6 README._

## TR1 — Add servicenow-kb (write-capable)
- [x] **TR1.1** Authored `agents/servicenow-kb.json` — posture write-capable, KB best-practices prompt, allowedTools (later extended with fs_write/artifact_* by output-surfaces).
- [x] **TR1.2** Added to `app.json` agents list (confirmed in manifest).
- [x] **TR1.3** `kb_knowledge` documented as the KB writable table in steering (NOTE: the writable-table allowlist itself was later REMOVED by simplify-write-gates; gate is now per-instance CRUD).
- [x] **TR1.4** Created `steering/servicenow-kb.md` (auto-included).

## TR2 — Remove servicenow-knowledge
- [x] **TR2.1** Deleted `agents/servicenow-knowledge.json` (confirmed gone, installed + source).
- [x] **TR2.2** Removed from `app.json` agents list (confirmed).
- [x] **TR2.3** Cleaned references in assistant prompt + steering routing tables.

## TR3 — Reframe servicenow-security
- [x] **TR3.1** Rewrote prompt → STANDING-POSTURE AUDITOR (confirmed in config), explicitly not re-running the gatekeeper's change-scoped review; read-only retained.

## TR4 — Amend servicenow-architect (explain mode)
- [x] **TR4.1** Added EXPLAIN MODE clause (confirmed in config); design loop intact.

## TR5 — Update assistant routing
- [x] **TR5.1** Updated routing in `servicenow-assistant.json` prompt: explain→architect, KB→kb, posture→security; dropped knowledge (confirmed).
- [x] **TR5.2** Updated `steering/servicenow-assistant.md` routing table to match.
- [ ] **TR5.3** Sync `specs/servicenow-assistant/design.md` §2 routing table to reference this spec. ← minor doc-consistency, still pending.

## TR6 — Docs
- [ ] **TR6.1** README agent-roles table → 8-agent roster (drop knowledge, add kb, security = posture auditor, architect = design + explain). ← pending (also covers servicenow-assistant T7 + simplify-write-gates note).

## TR7 — Install & verify
- [x] **TR7.1** Synced all changed/new/deleted files to source INCLUDING the knowledge deletion (confirmed: source manifest has no knowledge, kb present).
- [x] **TR7.2** User resynced + restarted gateway + fresh servicenow-assistant session.
- [x] **TR7.3** VERIFIED live in tests 1–6: kb mounts write-capable; knowledge gone; security answers a posture question (test #4); architect explains without forcing a spec (test #2); assistant routes explain→architect (#2) and KB→kb (#3); KB write stopped for approval / correctly reported the then-live gate (#3). Tests #7 (cron) and #8 (browser honesty) deferred by user.

## Dependencies & Notes
- Extends `specs/servicenow-assistant` T6 acceptance set.
- Deletion propagated to source — a future resync will NOT resurrect `servicenow-knowledge` (verified).
- No backend/route code change (posture route already prefers explicit `posture`).
- CAVEAT: TR1.3 references the writable-table allowlist, which simplify-write-gates later removed; the KB write gate is now per-instance CRUD + approval only.
