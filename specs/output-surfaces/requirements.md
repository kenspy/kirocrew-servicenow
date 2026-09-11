# Output Surfaces — Requirements

_Two output surfaces surfaced as broken during T6 verification: (1) agent-generated
documents print inline as markdown instead of a clickable card; (2) the Activity log UI
is always empty. Status: **APPROVED** (decisions locked with the user)._

## Motivation

### #1 — Generated docs should be clickable cards, not inline markdown
When a specialist agent (architect, kb, developer) generates a document — a spec, a KB
draft, a design/report — it prints the whole thing inline in chat. The user wants the
clickable file/artifact card (like the spec-file cards the host agent produces), not a
wall of markdown. Root cause: the specialist agents have **no file-write and no
artifact tool** in their `allowedTools` (only read/grep/glob + sn_* + spawn), so typing
into chat is the only output they have. Same class as the tester's missing shell lane —
the toolset can't produce the artifact the prompt asks for.

### #2 — Activity log is always empty
The `AuditService` is **in-memory per process** and the `Container` constructs it with
**no persistent store** (`AuditService()`), so:
- it does not survive a gateway restart, and
- writes made by a spawned specialist run in the **MCP process**, whose `Container` has
  its own empty in-memory log — while the UI's `/activity` route reads the **routes
  process** log. Different process = different list, so the UI never sees the writes.
The fix is a **shared persistent store** both processes append to and read from.

## Decisions (locked)

- **#1 output:** BOTH paths — a **file chip** (real file write) for quick drafts, and
  **artifacts** (`artifact_save`) for deliverables the user will revisit.
- **#1 location:** generated doc files live in **`~/.kiro/crew/app-data/servicenow/docs/`**
  (outside the synced app tree, per the resync-wipe lesson).
- **#2 store:** shared persistent audit log outside the synced tree
  (`~/.kiro/crew/app-data/servicenow/audit.jsonl`), appended by both processes.

## Acceptance Criteria

### OS1 — Agents can write document files
- **AC1.1** The doc-producing agents (architect, kb, developer, and the assistant when it
  itself summarizes) have a file-write tool granted.
- **AC1.2** Generated docs are WRITTEN to `~/.kiro/crew/app-data/servicenow/docs/<name>.md`
  rather than printed inline; the agent references the file, not a pasted body.
- **AC1.3** VERIFY (do not assume): a file written by a SPAWNED sub-agent surfaces as a
  clickable card in the parent chat. If it does not, fall back to having the assistant
  write/emit the card in the parent turn, or use the artifact path for that case.

### OS2 — Deliverables can be saved as artifacts
- **AC2.1** The assistant (and kb for published articles) can `artifact_save` a deliverable
  so it renders as a persistent, versioned panel.
- **AC2.2** Steering guides WHICH path: quick/interim draft → file chip; deliverable the
  user will revisit (final spec, published KB, report) → artifact.

### OS3 — Audit log persists and is shared cross-process
- **AC3.1** `AuditService` reads/writes a shared store at
  `~/.kiro/crew/app-data/servicenow/audit.jsonl` (append-only, one JSON object per line).
- **AC3.2** A write performed in the MCP process is visible to the `/activity` route in the
  routes process (both point at the same file).
- **AC3.3** The log survives a gateway restart.
- **AC3.4** `query()` filters (instance/table/op/outcome/since/until) work against the
  file-backed entries; concurrent appends from two processes do not corrupt the file
  (line-atomic append, tolerant read that skips a malformed trailing line).

### OS4 — Activity log UI populates
- **AC4.1** After a successful (or failed) write on an instance, a row appears in the
  Activity log with instance/tool/op/table/sys_id/outcome/timestamp.
- **AC4.2** Empty state remains the calm "no activity yet" (fail-soft), not an error.

## Non-Goals
- No change to the write gate (per-instance CRUD + approval) or the doc CONTENT.
- Not building a new UI panel for docs — file chips/artifacts use existing host surfaces.
- No cross-instance audit aggregation beyond the existing per-instance tag/filter.

## Open Questions (resolve in Design)
- **OQ1** Exact file-write tool name available to bundled agents (fs_write / built-in
  editor grant) — confirm what the platform exposes to an app agent's allowedTools.
- **OQ2** Whether a sub-agent file-write renders a parent-chat card (AC1.3 verification)
  determines whether file-chip is viable for the delegated path or artifacts carry it.
