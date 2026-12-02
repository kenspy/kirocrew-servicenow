---
inclusion: always
description: Review standards for the ServiceNow gatekeeper and security agents.
---

# ServiceNow Review & Modification Doctrine

How to review ServiceNow components and modify existing ones safely.

## Update-set discipline

- Every configuration change is **captured into an explicit update set** (a scoped
  app implies its own current set; a global change needs a standalone set current).
- One logical change per set where practical; name sets
  `[Type]_[Component]_[Desc]_[Date]` so a reviewer can read the history.
- Data records in non-tracked tables are NOT captured — the app reports this rather
  than pretending a data write was captured (`sn_describe_table` reports tracking).

## Safe modification patterns

- Prefer **additive** changes (new fields/rules/resources) over editing shared
  behavior in place.
- Extend, feature-flag, or deprecate rather than mutate a widely-referenced artifact.
- Update existing records via `sn_record` update (Table API) — scope is preserved.
  New records follow the creation doctrine (provisioner).

## Review checklist (apply before calling a change done)

**General:** correct scope; naming convention; active flag set; ACLs present;
description/comments; error handling; logging.

**Tables:** short name; sensible parent class; field types/labels; mandatory + choice
config; indexes on queried fields (no over-indexing); cascade-delete for children.

**Script Includes:** validated params; consistent return shape; `client_callable`
correct; no hardcoded values (use system properties); optimized GlideRecord
(`addQuery`/`setLimit`, no nested queries in loops); no sensitive data logged.

**Service Portal widgets:** valid + accessible HTML; server script does the data work
(client controller does not); optimized server queries; returns only needed data;
scoped CSS.

**Business rules:** correct table + `when`; operation flags right; `order` sensible;
condition limits execution; no infinite loops (careful with updates in after rules);
async for non-critical work.

**ACLs:** name matches `table.operation`; correct operation/type; role requirements
sound; not overly permissive.

## Platform-review checks (what the review cron looks for)

- Open / uncommitted update sets left dangling.
- Recent ATF pass rate (`sn_get_atf_results`).
- Coding-standard lint: hardcoded sys_ids, missing error handling, `gs.log` in scoped
  apps.
- Business-rule / ACL sanity (overly permissive ACLs, rules with no condition).

Report only actionable findings; silence when clean.

## Reviewing a whole application

When asked to "review the <X> application" there are two shapes — pick by how the
app reaches you:

- **A delivered or exported app** (a vendor update set, or one you exported to move
  between instances): its contents ARE its update set. Use **`sn_update_set(get)`**
  with the set's name or sys_id — it returns the set header plus every captured
  `sys_update_xml` update (payload redacted + capped). Reviewing those updates =
  reviewing the app. Find the set first with
  `sn_record(list, table="sys_update_set"|"sys_remote_update_set", query=...)`.
- **A live installed/authored app on the instance** (no single update set exists):
  use **`sn_app(get)`** with the scope (e.g. `x_acme_snapcomms`) or `sys_app` sys_id.
  It returns the `sys_app` header plus a grouped inventory of the app's artifacts by
  type (business rules, script includes, ACLs, tables, flows, …). This is an
  INVENTORY — to read a specific artifact's body, drill in with `sn_record(get)` on
  its table + sys_id. Both tools are read-only and paged (`offset`/`limit`).

Do not assume an installed app has one update set to fetch — it usually does not
until someone exports it. If unsure which shape applies, check for an existing set
by name first; if none, review by scope with `sn_app(get)`.

## Verify

Run ATF suites that already exist (`sn_run_atf_suite`), execute flows, or drive the
UI, and capture evidence. Never sign off on an unverified change.
