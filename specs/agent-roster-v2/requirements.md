# Agent Roster v2 — Requirements

_Restructure of the ServiceNow app's bundled agent roster, decided in the session that
built `servicenow-assistant`. Companion to `specs/servicenow-assistant/`. Status:
**APPROVED** (roster decisions locked with the user)._

## Motivation

While standing up the `servicenow-assistant` coordinator, review of the roster surfaced
two problems:

1. **`servicenow-knowledge` was the wrong agent.** Named as if it managed Knowledge
   Base articles, it was actually a read-only "explain the instance" agent with no
   write tools — it could not create/update `kb_knowledge` articles. Its read-and-explain
   duty overlaps almost entirely with the architect's discover phase.
2. **KB authoring had no home.** The user wants an agent that reviews existing KB
   articles and creates/updates specific ones following ServiceNow KB best practices —
   a write-capable role that did not exist.

`servicenow-security` was also interrogated for overlap with the `servicenow-review`
checklist (run by architect + gatekeeper) and **kept**, on the basis that a standing,
change-independent posture audit ("is the instance as it stands exposed?") has no other
home — but it must be **reframed** so it does not merely duplicate the change-scoped
review.

## Decisions (locked)

- **DROP** `servicenow-knowledge`.
- **ADD** `servicenow-kb` (write-capable) — review/create/update KB articles per best practices.
- **REFRAME** `servicenow-security` → standing-posture auditor (instance exposure, independent of any change), distinct from the gatekeeper's change-scoped review.
- **AMEND** `servicenow-architect` → may stop at "explain how X works" without proceeding to a full spec (absorbs the dropped knowledge agent's explain duty).
- Net roster stays at **8** agents.

## Target Roster

| Agent | Posture | Role |
|---|---|---|
| servicenow-assistant | coordinator | front door — routes + light reads |
| servicenow-architect | read-only | design + plain "explain how it works" |
| servicenow-developer | write-capable | build (dev) |
| servicenow-admin | write-capable | build (platform / scope) |
| servicenow-security | read-only | standing-posture auditor (instance exposure) |
| servicenow-gatekeeper | reviewer | change review + verdict worknote |
| **servicenow-kb** | write-capable | review / create / update KB articles (best practices) |
| servicenow-tester | verify | UAT |

## User Stories & Acceptance Criteria

### RR1 — KB authoring agent exists
- **AC1.1** `servicenow-kb` can read existing KB articles (`kb_knowledge` and related tables).
- **AC1.2** It can create and update specific KB articles, gated: every write approved by the user, KB tables on the writable-table allowlist, instance CRUD perms enforced.
- **AC1.3** Its prompt encodes ServiceNow KB best practices (article structure/templates, correct knowledge base + category, workflow states draft→review→published, retirement, avoiding duplicates).
- **AC1.4** Posture badge = `write-capable`.

### RR2 — Knowledge agent removed cleanly
- **AC2.1** `servicenow-knowledge.json` deleted and removed from the manifest `agents` list.
- **AC2.2** No dangling references remain (assistant prompt/steering, README, spec docs, routing table).

### RR3 — Security reframed as standing-posture auditor
- **AC3.1** Prompt scopes it to change-INDEPENDENT posture audits: who holds admin/security_admin, world-open ACLs, unrestricted business rules, credential/alias placement, scope boundaries.
- **AC3.2** It explicitly does NOT re-run the gatekeeper's change-scoped `servicenow-review` checklist (no duplication); it answers "is the instance exposed?", not "is this change safe?".
- **AC3.3** Stays read-only.

### RR4 — Architect absorbs "explain"
- **AC4.1** Architect prompt allows stopping at a findings/explanation report without proceeding to Requirements→Design→Tasks when the user only wants to understand how something works.
- **AC4.2** The discover→concerns→spec loop is unchanged for actual design/maintenance requests.

### RR5 — Assistant routing updated
- **AC5.1** "explain / document / how does X work" → `servicenow-architect` (explain mode).
- **AC5.2** "review / create / update a KB article" → `servicenow-kb`.
- **AC5.3** "is my instance exposed / audit posture" → `servicenow-security`.
- **AC5.4** No route points at the removed `servicenow-knowledge`.

## Non-Goals
- No change to the write-gate model (every write still user-approved), the provisioner/Table-API doctrine, or the browser-lane posture.
- No new tools beyond granting `servicenow-kb` the existing write tools scoped to KB tables.
- Cross-instance / drift features remain v2 (unchanged).

## Open Questions
- **QR1:** Read-only agent that was `servicenow-knowledge` is being DROPPED, not renamed — confirmed. (If a dedicated quick-answer "explainer" is later wanted, it's a new spec.)
- **QR2:** Exact KB tables for the writable-table allowlist — `kb_knowledge` for sure; include `kb_knowledge_base`, `kb_category`? (Decide in Design.)
