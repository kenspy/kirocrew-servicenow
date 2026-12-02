---
inclusion: always
description: Output and report formats for ServiceNow agents.
---

# ServiceNow Output Doctrine

How agents deliver generated documents (specs, KB drafts, designs, reports) so they
appear as a clickable card, NOT as a wall of inline markdown in chat.

## Write or save — never paste the full body inline

When you produce a document, do NOT print the whole document into the chat. Instead:

- **Quick or interim draft** (a spec in progress, a scratch analysis, a proposed KB
  body for review) → **`fs_write`** a `.md` file. It renders as a clickable file card.
- **Deliverable the user will revisit** (a final Requirements→Design→Tasks spec, a
  published KB article, a report) → **`artifact_save`** it. It renders as a persistent,
  versioned panel.

Then reference it in chat with a one-line summary and what it contains — the user opens
the card, they don't scroll the body.

## Where files go

Write generated `.md` files under **`~/.kiro/crew/app-data/servicenow/docs/`** (create
the directory if missing). This is outside the synced app tree, so a resync never wipes
it. Name files `<slug>-<YYYYMMDD-HHMM>.md` to avoid clobbering a prior draft.

## What still goes inline

Short answers, findings summaries, routing decisions, and the one-line "here's the doc
I wrote" pointer stay inline. Only the DOCUMENT body moves to a file/artifact.
