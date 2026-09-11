# Agent Roster v2 — Design

_Status: **APPROVED**. Implements the Requirements roster decisions._

## 1. servicenow-kb (NEW, write-capable)

**Config `agents/servicenow-kb.json`:**
- `name`: `servicenow-kb`
- `posture`: `write-capable`
- `description`: "ServiceNow Knowledge Base specialist — reviews existing KB articles and creates/updates specific ones following ServiceNow KB best practices. Write-capable, gated: every write user-approved, KB tables on the allowlist, instance CRUD perms enforced."
- `prompt` encodes:
  - Read existing articles first (`sn_record` list/get on `kb_knowledge`) — never author blind; check for duplicates/existing coverage.
  - Best practices: KCS-style structure (issue/environment/resolution or the org's template), correct knowledge base + category, meaningful short description, workflow state discipline (draft → review → published; retire rather than delete), avoid PII/secrets in article bodies.
  - Writes go through the same gate as developer/admin: confirm active instance, present the exact article change, STOP for user approval; per-op CRUD + writable-table allowlist enforced downstream.
  - Respects the create-via-provisioner doctrine if a KB record lands in a scoped app (usually KB is global — note the distinction).
- `allowedTools`: `read`, `grep`, `glob`, `@core/sn_whoami`, `@core/sn_record` (read + gated write), `@core/sn_describe_table`, `@core/sn_add_worknote`, `@core/sn_audit_log`. (Write ops on `sn_record`/`sn_add_worknote` are the KB write path.)
- `resources`: `file://.kiro/steering/**/*.md`, `skill://skills/servicenow-developer/SKILL.md`.
- `mcpServers.core`: bundled python3.12 + server.py block (same as all others).

**Writable-table allowlist (QR2 resolved):** add `kb_knowledge` (article records). `kb_knowledge_base` and `kb_category` are structural/admin tables — NOT added by default (creating knowledge bases/categories is an admin act; leave to `servicenow-admin`). KB authoring writes `kb_knowledge` only.

## 2. servicenow-knowledge (REMOVED)
- Delete `agents/servicenow-knowledge.json`.
- Remove `"agents/servicenow-knowledge.json"` from `app.json` `agents` list.
- Grep-and-clean references: assistant prompt, `steering/servicenow-assistant.md` routing table, README, `specs/servicenow-assistant/*` routing mentions.

## 3. servicenow-security (REFRAMED, still read-only)
Prompt rewrite — from "audit + report findings" (which overlapped the review checklist)
to **standing-posture auditor**:
- Scope: change-INDEPENDENT instance exposure — elevated-access grants (admin/security_admin/impersonator), world-open or overly-broad ACLs, unrestricted business rules, credential/connection-alias placement (aliases only, never secret values), scope-boundary leaks.
- Explicitly: does NOT re-run the gatekeeper's change-scoped `servicenow-review` checklist. Answers "is the instance exposed as it stands?", not "is this change safe?".
- Stays read-only; reports findings by severity; hands remediation to developer/admin as a plan.

## 4. servicenow-architect (AMENDED)
Add an "explain mode" clause to the prompt:
- When the user only wants to understand how something works (not design a change), the architect may run its discover reads and STOP at a findings/explanation report — it does not have to proceed to Requirements→Design→Tasks.
- The full discover→concerns→spec loop is unchanged for design/maintenance requests.

## 5. servicenow-assistant routing (UPDATED)
Design §2 routing table (in `specs/servicenow-assistant/design.md`) and
`steering/servicenow-assistant.md` updated:

| Intent | Route to |
|---|---|
| design / plan / maintenance | servicenow-architect |
| **explain / document / how does X work** | **servicenow-architect (explain mode)** |
| build / create / update / apply | servicenow-developer / servicenow-admin (gated write) |
| audit / **is my instance exposed** / posture | servicenow-security |
| review a change / verdict worknote | servicenow-gatekeeper (reviewer) |
| **review / create / update a KB article** | **servicenow-kb** (gated write) |
| test / verify / UAT | servicenow-tester |

The removed `servicenow-knowledge` row is deleted; "explain" moves to architect, KB work goes to the new kb agent.

## 6. Posture route (no code change needed)
`backend/routes.py` `_agent_capability` already prefers an explicit `posture` field, so
`servicenow-kb` (`write-capable`) and the reframed security (`read-only`) tag correctly
with no route change. Removing knowledge just drops a manifest entry.

## Design Decisions
- **DDR1** KB writes reuse the existing gated write path — no new tool, no new gate; just a KB-scoped role with the write tools + `kb_knowledge` on the allowlist.
- **DDR2** "Explain" lives on the architect, not a standalone agent, to avoid re-creating the redundancy we just removed.
- **DDR3** Security's distinctness is enforced by PROMPT (standing-posture vs change-scoped), since both it and the gatekeeper read similar tables — the separation is role/intent, not tool grant.
- **DDR4** Roster count stays 8; net swap (knowledge → kb) + two prompt reframes.
