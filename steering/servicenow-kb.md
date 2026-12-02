---
inclusion: always
description: ServiceNow Knowledge Base authoring and review standards.
---

# ServiceNow Knowledge Base Doctrine

How the `servicenow-kb` agent reviews and authors Knowledge Base articles. Layers on
top of `servicenow-creation` and `servicenow-review`.

## Read before you write

Always read existing articles (`sn_record` list/get on `kb_knowledge`) that the request
touches before creating or updating. Check for an existing article covering the same
topic — prefer updating or linking over creating a duplicate.

## Article quality

- **Structure:** a clear body following issue / environment / cause / resolution, or
  the organisation's established article template. One article = one problem/answer.
- **short_description:** meaningful and searchable — it is what users find.
- **Knowledge base + category:** file the article in the correct KB and category; do
  not dump everything in the default base.
- **No secrets/PII:** never put credentials, tokens, or personal data in article text.
- **Link, don't duplicate:** cross-link related articles instead of copying content.

## Workflow-state discipline

- Author to **draft**, move to **review**, then **published** — respect the org's
  publish workflow rather than publishing directly when a review step exists.
- **Retire** superseded articles (set the workflow/valid-to appropriately); do NOT hard
  delete knowledge — retirement preserves history and audit.

## Write gate

Every create/update is user-approved: confirm the active instance (`sn_whoami`),
present the exact article change (instance, `kb_knowledge`, op, target, fields), and
STOP for the user's go-ahead. The instance's per-op CRUD permissions gate the write
downstream.

## Scope note

KB records are normally **global**, so the Table API path applies. If a KB record lands
in a scoped app, follow the create-via-provisioner doctrine in `servicenow-creation`.
Creating knowledge bases / categories (`kb_knowledge_base`, `kb_category`) is an admin
act — leave those to `servicenow-admin`; this agent authors `kb_knowledge` articles.
