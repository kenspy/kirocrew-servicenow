# servicenow-assistant — Design

_Status: **APPROVED** (Phase 2), with the gatekeeper reviewer-of-record reframe folded in._

## 1. Role & Placement
A new bundled agent `servicenow-assistant`, added to `app.json`'s `agents` list
alongside the existing seven. It is the user's default ServiceNow front door: a
**ServiceNow-aware coordinator** that reads lightly, routes work to specialists via
`spawn_run`, and synthesizes results. It coexists with direct specialist access (Q3).

## 2. Delegation Architecture

```
User ──▶ servicenow-assistant  (read-only itself; owns the conversation)
              │  interprets intent → classifies request → routes
              │
   ┌──────────┼───────────────────────────────────────────┐
   ▼          ▼            ▼           ▼          ▼          ▼
architect  developer/   security   gatekeeper  knowledge  tester
(design)   admin        (audit)    (reviewer)  (docs)     (UAT)
           (WRITES —
            gated)
              │
        results synthesized ──▶ one coherent reply ──▶ User
```

**Routing table (intent → specialist):**

| Request signal | Route to | Notes |
|---|---|---|
| "design", "plan", "how should we build", maintenance/blast-radius | `servicenow-architect` | read-only discover→concerns→spec |
| "build", "create", "update", "apply the change" | `servicenow-developer` (dev) / `servicenow-admin` (platform/scope/update-set) | **write → user approval first** |
| "audit", "ACLs", "roles", "who can", "secrets" | `servicenow-security` | read-only |
| "review this change", quality check, verdict worknote | `servicenow-gatekeeper` | **reviewer of record** — runs `servicenow-review` checklist, writes verdict worknote (update-only). Reviews; does **not** authorize — the user is the authority. |
| "explain", "document", "how does X work" | `servicenow-knowledge` | read-only |
| "test", "verify", "UAT", "impersonate" | `servicenow-tester` | browser-lane caveat applies |

**Multi-specialist orchestration:**
- Independent legs (e.g. security audit + knowledge doc) → single `spawn_run` batch, parallel.
- Dependent legs (design → build → review) → sequenced across turns; never dispatch a leg needing a still-running leg's output.

## 3. Write-Gate Flow (Q1 — approve every write; reviewer inserted before go/no-go)

```
Change built/proposed by developer/admin
   → assistant routes to gatekeeper (reviewer of record)
        · runs servicenow-review checklist (update-set discipline,
          hardcoded sys_ids, error handling, ACL sanity)
        · writes verdict as a worknote on the story/record
   → assistant confirms active instance (sn_whoami)
   → assistant presents the reviewed change + verdict + {table, op, records, update-set} to USER
   → STOP, ask user for explicit go/no-go   ← the authorization gate
   → on approval → spawn_run(developer/admin) to apply/promote
   → per-op CRUD gates + writable-table allowlist still enforced downstream
```
The assistant itself holds **no write tools** — approval gates the *spawn*, and the
specialist's own gates gate the *execution*. Defense in depth, unchanged.

## 4. Escalation & Clarification (R4)
- **Interactive session:** asks inline, waits (`[OPTIONS:]` / question pattern).
- **Cron/scheduled context:** delivers findings + any blocking question via the
  configured channel — `session="origin"` to inject into the originating dashboard
  chat, or Slack DM/dashboard notification — and **does not silently guess**. Silent
  when nothing actionable.
- Mirrors the architect's *report findings + concerns → stop for user* discipline.

## 5. Cron Authorship (Q2)
- On "send me an update every morning" / "at 12 PM", the assistant composes a
  `cron_add`: derives schedule (`cron_expr`/`at_time`), sets
  `agent="servicenow-assistant"`, writes the check+report message, chooses
  `persistent_session` (true for a continuing thread like daily standup).
- **Shows the full proposed cron (schedule, message, agent, channel) and waits for
  approval before calling `cron_add`.** Never arms silently.
- Delivery default: inline via `session="origin"` (DQ2); Slack DM when the user asks
  to be DM'd. Notify-on-actionable, `silent:true` otherwise.

## 6. Browser-Lane Honesty (R5)
When a route lands on a Flow Designer / spoke-wizard / UI-only step, the assistant
surfaces it as **human-in-the-loop**: exact manual steps or an attach-mode
recommendation, clearly labeled — never a claim that a headless sub-agent completed
it. (Inherits the known T9 gap; just reports it honestly.)

## 7. Anti-Monolith Constraint
Prompt hard-line: _"You are ServiceNow-aware enough to understand requests and route
them, and to answer trivial read-only context questions from a quick
`sn_whoami`/sample. You DELEGATE all substantive specialist work — design, audit,
build, review, documentation, UAT — via spawn_run. You do NOT do that work yourself
even when capable. Doing so defeats your purpose."_

## 8. Agent Config (proposed `servicenow-assistant.json`)
- **allowedTools:** `read`, `grep`, `glob`, `@kirocrew-core/spawn_run`,
  `@kirocrew-core/spawn_list`, `@kirocrew-core/cron_add`, `@kirocrew-core/cron_list`,
  `@kirocrew-core/cron_remove`, and **read-only** `sn_*` (`sn_whoami`, `sn_record`,
  `sn_describe_table`, `sn_flow`, `sn_get_atf_results`, `sn_audit_log`). **No**
  `sn_add_worknote`, no write path.
- **resources:** `file://.kiro/steering/**/*.md`, `skill://skills/servicenow-developer/SKILL.md`.
- **mcpServers.core:** same bundled `python3.12` + `server.py` block as the other seven.
- **welcomeMessage:** _"ServiceNow assistant ready. Tell me what you need — I'll research it, pull in the right specialist, and check with you before anything changes."_

## 9. Design Decisions / Constraints
- **DD1** Coordination is `spawn_run` delegation, not agent-switching (platform reality).
- **DD2** Sub-agent tool/roster binds at **session creation** — a fresh session is required to pick up the new agent.
- **DD3** Sub-agents inherit context; the assistant passes the active-instance fact in task text and scopes `include_*` per leg (e.g. `include_project` off for pure SN reads).
- **DD4** Fluent (`now-sdk`) SDK lane explicitly **out of scope** (non-goal).
- **DD5** No app backend/route changes — pure agent-config addition (+ one Agents-card posture tag).
- **DD6** Segregation of duties: reviewer ≠ builder ≠ approver. `servicenow-gatekeeper` reviews and records (update-only); `developer`/`admin` build; the **user** authorizes. No agent holds approval authority — the gatekeeper's verdict is a documented quality artifact, not a permission to ship.

## Resolved Design Questions
- **DQ1** — Agents card shows `servicenow-assistant` with a distinct **"coordinator"** posture tag (folds into the pending explicit-posture fix).
- **DQ2** — Default cron channel = inline (`session="origin"`) for dashboard-origin; Slack DM on request.
