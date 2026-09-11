# servicenow-assistant — Tasks

_Status: **IN PROGRESS** — T1–T4 complete; T5.1–T5.2 done (installed + gateway restarted/verified). Remaining: T5.3 (open fresh session), T6 (acceptance), T7 (README)._

## T1 — Author the agent config
`agents/servicenow-assistant.json`
- [x] **T1.1** `name`, `description` = "user's ServiceNow assistant — a ServiceNow-aware coordinator that researches read-only and delegates specialist work via sub-agents; approves nothing, changes nothing without user go-ahead."
- [x] **T1.2** `prompt` encoding: (a) routing table §2; (b) anti-monolith line §7; (c) write-gate flow §3 (confirm instance → present change → **stop for user approval on every write**); (d) gatekeeper = reviewer-of-record, SoD note DD6; (e) escalation contract §4; (f) cron authorship §5 (show cron before arming); (g) browser-lane honesty §5/§6.
- [x] **T1.3** `allowedTools`: `read`, `grep`, `glob`, `@kirocrew-core/spawn_run`, `@kirocrew-core/spawn_list`, `@kirocrew-core/cron_add`, `@kirocrew-core/cron_list`, `@kirocrew-core/cron_remove`, read-only `@core/sn_whoami|sn_record|sn_describe_table|sn_flow|sn_get_atf_results|sn_audit_log`. **No** `sn_add_worknote`, no write tool.
- [x] **T1.4** `resources`: `file://.kiro/steering/**/*.md`, `skill://skills/servicenow-developer/SKILL.md`.
- [x] **T1.5** `mcpServers.core`: identical bundled `python3.12` + `server.py` block as the other seven.
- [x] **T1.6** `welcomeMessage`.

## T2 — Register in the manifest
`app.json`
- [x] **T2.1** Add `agents/servicenow-assistant.json` to the `agents` list.
- [x] **T2.2** Confirm no manifest field beyond `agents` needs it (no route/backend change — DD5).

## T3 — Steering for the coordinator role
- [x] **T3.1** New `.kiro/steering/servicenow-assistant.md` (auto-included): delegation doctrine — always route substantive work, never build/audit/document/verify directly; every write is user-gated; gatekeeper reviews (never authorizes); surface browser-lane steps as human-in-the-loop; show crons before arming.
- [x] **T3.2** Verify it doesn't contradict `servicenow-architecture` / `servicenow-creation` / `servicenow-review` (it layers on top).

## T4 — Agents-card posture tag (DQ1)
- [x] **T4.1** Add a **"coordinator"** posture for `servicenow-assistant` (developer=write-capable, admin=write-capable, architect=read-only, gatekeeper=reviewer, security=read-only, knowledge=read-only, tester=verify, **assistant=coordinator**).
- [x] **T4.2** `backend/routes.py` `_agent_capability` now prefers an explicit `posture` field over the `allowedTools` heuristic (fixes the "all show write-capable" backlog bug); all 8 configs carry an explicit `posture`.

## T5 — Install & load
- [x] **T5.1** Installed (via user resync) — installed app carries the assistant, updated manifest, steering, and the routes.py posture fix.
- [x] **T5.2** Gateway restarted and verified (`kirocrew status` running; `app list` shows servicenow v0.2.0 enabled). Roster + routes reloaded.
- [ ] **T5.3** Start a **brand-new** chat session pinned to `servicenow-assistant` (DD2 — tool/roster binds at session creation). ← next, user action

## T6 — Verify (acceptance)
- [ ] **T6.1** New session with `servicenow-assistant`: confirm it mounts and its tool list includes `spawn_run` + read-only `sn_*` and **excludes** write tools.
- [ ] **T6.2** **Route test (read):** "explain how integration X is wired" → spawns `servicenow-knowledge`, synthesizes, no direct deep work itself.
- [ ] **T6.3** **Write-gate test:** "create record Y" → confirms instance, presents the change, **stops for approval**, only spawns developer/admin after go-ahead.
- [ ] **T6.4** **Reviewer test:** a proposed change → routes to gatekeeper for checklist + verdict worknote, then brings verdict to user for go/no-go (SoD intact).
- [ ] **T6.5** **Cron test:** "send me a ServiceNow update every morning" → composes the cron, **shows schedule+message+agent, waits**, arms only on approval; default delivery inline (`session="origin"`).
- [ ] **T6.6** **Browser-lane test:** a Flow Designer step → surfaces manual/attach steps labeled human-in-the-loop, no false "done."
- [ ] **T6.7** **Coexist test:** confirm the seven specialists remain directly selectable (Q3).

## T7 — Docs
- [ ] **T7.1** README: add `servicenow-assistant` to the agent-roles table as the default front door; note SoD (reviewer ≠ builder ≠ approver=user) and the every-write-approval rule.

## Dependencies & Notes
- T1→T2→T5→T6 sequential; T3 and T4 parallelizable with T1.
- **Independent of** other backlog blockers (provisioner import, browser-lane driver) — the assistant *surfaces* those gaps but doesn't need them resolved to ship.
- No secrets touched; no backend/route code; pure config + steering + one UI posture tweak.
