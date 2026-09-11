# app-review-tools — Requirements

Status: PHASE 1 (Requirements) — awaiting approval before Design.
Author: markensongilles · Date: 2026-09-11

## Problem

An agent asked to "review the SnapComms application `x_acme_snapcomms`" has no
single reliable entry point. The `sn_*` surface can reach the artifacts (via
`sn_record(list)` filtered by scope) but the agent must KNOW which tables to sweep
and how to group them, and there is no way to fetch one update set together with
its captured updates in a reviewable payload. "Review the app" has two legitimate
meanings and we serve neither cleanly today:

- **Delta / delivered-app review** — a received or exported app travels as an
  update set (`sys_update_set` / `sys_remote_update_set`) whose `sys_update_xml`
  rows ARE the app's contents. Reviewing those rows = reviewing the app.
- **Live installed-app review** — an app installed/authored on the instance is not
  in one update set; its artifacts are tagged by `sys_scope`. Reviewing it means
  enumerating scope membership.

## Goals

Add two READ-ONLY MCP tools and wire them to the review roster + app-details page.

### R1 — `sn_update_set(get)`: fetch one update set + its updates
- **AC1.1** Accepts EITHER an update set `sys_id` OR a name (resolve name -> sys_id;
  ambiguous name returns the candidates, does not guess).
- **AC1.2** Covers both `sys_update_set` (local) and `sys_remote_update_set`
  (retrieved/vendor) — the caller should not need to know which.
- **AC1.3** Returns the update set header (name, state, scope/application,
  release date, description) plus its `sys_update_xml` child rows.
- **AC1.4** Each child row returns: update name, type (target table), target
  record name + sys_id, and the update PAYLOAD, **capped + redacted reusing the
  existing audit sanitize path** (redact-then-cap; never leak a secret in a
  truncated preview).
- **AC1.5** A large update set is bounded: payloads are capped per row; if the row
  count exceeds a limit the result is paged (offset/limit) rather than returning
  megabytes in one call.
- **AC1.6** No `list` variant — `sn_record(list, table="sys_update_set", ...)`
  already enumerates update sets. This tool is get-with-children only.

### R2 — `sn_app(get)`: inventory one scoped app by scope
- **AC2.1** Accepts EITHER a scope string (`x_acme_snapcomms`) OR a `sys_app` sys_id.
- **AC2.2** Returns the `sys_app` record (name, scope, version, vendor, short_description).
- **AC2.3** Returns a GROUPED inventory of the app's artifacts — `sys_metadata`
  where `sys_scope` = the app — bucketed by type (business rule, script include,
  ACL, table, flow, client script, UI action, …): type -> count + per-row metadata
  (name, sys_id, updated-on/by).
- **AC2.4** INVENTORY ONLY — no artifact bodies inline. Full bodies are fetched on
  demand via the existing `sn_record(get)`. This keeps the call bounded for a large app.
- **AC2.5** Summary-first: a big app returns grouped counts + row metadata, paged if
  the row count is large; it never dumps every artifact body.

### R3 — Read-only + gating
- **AC3.1** Both tools are READS. They pass the active instance's per-op READ gate
  and make NO writes; no interaction with the create/update/delete gates.
- **AC3.2** Honor the active instance only (same model as every other `sn_*` read).

### R4 — Agent wiring
- **AC4.1** Grant both tools to the review/audit roster: `servicenow-architect`
  (maintenance/review), `servicenow-security` (posture audit),
  `servicenow-gatekeeper` (verdict). Coordinator `servicenow-assistant` keeps its
  read-only routing surface and MAY hold them for context checks (TBD in Design).
- **AC4.2** Do NOT grant to write-only or unrelated agents.

### R5 — Surfaces
- **AC5.1** App-details page lists both new tools in the tool inventory.
- **AC5.2** A short steering doc tells the architect HOW to use them for a
  "review the app" request: delivered/exported app -> `sn_update_set(get)`;
  live installed app -> `sn_app(get)` then drill in via `sn_record(get)`.

## Non-goals

- No `list` tool for update sets (R1 AC1.6).
- No artifact bodies inline in `sn_app(get)` (R2 AC2.4).
- No EXPORT capability — we do not create/convert an app to an update set (that
  stays a UI/API action the user performs); we only READ existing ones.
- No cross-instance comparison/drift (still v2).
- No write path of any kind.

## Open questions (resolve in Design)

- DQ1: exact per-row payload cap size for `sn_update_set(get)` (reuse the 8KB audit
  cap, or a larger one since update XML is legitimately bigger?).
- DQ2: default page size for both tools' child/artifact rows.
- DQ3: does `servicenow-assistant` get read grants for these, or stay purely routing?

## Approval

- [ ] Requirements approved -> proceed to Design
