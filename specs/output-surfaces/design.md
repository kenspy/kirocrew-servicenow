# Output Surfaces — Design

_Status: **APPROVED**. Two independent surfaces; both fixable without new UI._

## Part A — Generated docs as cards (#1)

### A1. Grant output tools to doc-producing agents
Add to `allowedTools` (confirmed grantable names — docs/agents.md uses `fs_read`;
`fs_write` is the built-in write tool):
- **`fs_write`** (+ `fs_read` where missing) — for the file-chip path.
- **`@kirocrew-core/artifact_save`**, `artifact_update`, `artifact_get`, `artifact_list`
  — for the artifact path.
Agents to update: `servicenow-architect`, `servicenow-kb`, `servicenow-developer`, and
`servicenow-assistant` (so the coordinator can save a synthesized deliverable).

### A2. Doc location
Generated files go under **`~/.kiro/crew/app-data/servicenow/docs/`** (outside the synced
tree). Agents create the dir if missing. Naming: `<slug>-<YYYYMMDD-HHMM>.md` to avoid
clobber. (Steering will state this path.)

### A3. Which surface — steering rule
- **Quick/interim draft** (a spec-in-progress, a scratch analysis) → `fs_write` a `.md`
  under the docs dir → renders as a clickable **file chip**.
- **Deliverable the user will revisit** (final Requirements→Design→Tasks, a published KB
  article body, a report) → `artifact_save` → persistent **artifact panel**.
New steering `steering/servicenow-output.md` (auto-included) encodes the choice + the
"write/save, don't paste inline" rule.

### A4. Sub-agent card verification (AC1.3 — MUST verify, not assume)
The doc producers are SPAWNED sub-agents. Before relying on the file-chip path for
delegated work, VERIFY a sub-agent `fs_write` surfaces a card in the PARENT chat.
- If YES → file-chip path works for delegated docs.
- If NO → the assistant, on receiving the sub-agent's result, writes the file (or
  `artifact_save`s it) in the PARENT turn so the card renders. Design allows either;
  the verification picks the runtime path. (Recorded as a risk, resolved at test time.)

## Part B — Persistent, shared audit log (#2)

### B1. File-backed AuditService
`AuditService` gains a persistent JSONL backing at
**`~/.kiro/crew/app-data/servicenow/audit.jsonl`** (resolved off the same `_STORE` as
config/secrets so the env override + app-data default apply uniformly):
- `record(...)` — append one JSON object (the entry dict) as a line, `open(..., "a")`,
  one `write()` of a single `line + "\n"` (POSIX line-atomic for small lines → safe for
  two processes appending).
- `query(...)` — read the file, parse line by line, **skip a malformed trailing line**
  (a torn concurrent append), apply the existing in-memory filter predicate.
- Keep the in-memory list as a write-through cache for the current process; the FILE is
  the cross-process source of truth that `query` reads fresh (so the routes process sees
  the MCP process's appends).

### B2. Container wiring
`container.py` constructs `AuditService(path=_STORE / "audit.jsonl")` instead of the
bare `AuditService()`. Both the routes-process container and the MCP-process container
resolve the same `_STORE`, so both point at the same file. **This is the actual bug
fix** — the store was never wired.

### B3. Records service already calls audit.record on writes
No change needed to the write path itself — `RecordsService` already records; the entries
were just landing in a per-process memory list. Once the store is file-backed and shared,
those same `record()` calls persist and cross-process-surface.

### B4. Route unchanged
`/activity` still calls `c.audit.query(...)`; it now reads the shared file. UI unchanged
(already fail-soft empty state).

## Design Decisions
- **DDO1** Reuse `_STORE` for both docs/ and audit.jsonl — one storage root, already
  env-overridable and resync-safe.
- **DDO2** JSONL append (not a DB) — simplest cross-process-safe append; line-atomic;
  tolerant read. No new dependency.
- **DDO3** Verify sub-agent→parent card behavior before committing the file-chip path for
  delegated docs (AC1.3); artifacts are the fallback that definitely renders.
- **DDO4** `fs_write` is auto-approved only if the user allows it; the app cannot force
  auto-approve — note that generated-doc writes may prompt once (acceptable).

## Test Plan (folds into the combined verification pass)
- Docs: ask the assistant for a spec → expect a file chip (or artifact) card, not inline
  markdown; confirm the file lands under app-data/docs/.
- Audit: perform a write on the PDI via the assistant→developer path → the Activity log
  UI shows the row (cross-process); restart the gateway → the row is still there.
