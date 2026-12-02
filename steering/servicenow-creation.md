---
inclusion: always
description: How ServiceNow records are created: provisioner, scope and update set rules.
---

# ServiceNow Creation Doctrine

How the ServiceNow Developer app creates and modifies records correctly. This is
non-negotiable — getting scope wrong silently puts artifacts in Global and breaks
deployment.

## 🚨 The core rule: create vs update

**Creating a NEW record in a scoped app** → MUST go through the **provisioner**
(a global-scope Scripted REST API that runs `gs.setCurrentApplicationId(SCOPE_ID)`
server-side before inserting). The plain Table API / a bare create **always** lands
the record in **Global**, regardless of any `sys_scope` field you set — a ServiceNow
platform limitation.

**Updating or deleting an EXISTING record** → the Table API is correct; the record's
identity already carries its scope. Use `sn_record` update/delete.

The app enforces this: `sn_record create` / `sn_bulk create` on a scoped table
(`x_*`) route through the provisioner automatically, and a raw scoped create is
refused. You do not manually pick the path — but you MUST understand it so you plan
scoped creates knowing the provisioner has to be installed.

## Getting SCOPE_ID right

`SCOPE_ID` is the **sys_id from `sys_scope`**, NOT the `x_vendor_app` scope string.
Resolve it with `sn_record` list on `sys_scope` (`query: scope=x_vendor_app`), and
pass the returned sys_id as the create's `scope_sysid`. `update_set_sysid` is likewise
a `sys_update_set` sys_id. Both are validated as 32-char hex; a scope string is
rejected.

## The provisioner: one API, many resources

- **One Scripted REST API per app**, MANY resources — never one API per component
  type. The app ships this API (`provisioner`, namespace `x_kcrew_snd`); additional
  resources are added to it, not to new APIs.
- Each resource creates **3–7 related components**; keep each resource body **under
  ~50KB** (ServiceNow script size limit). Split large groups into more resources.
- **Enable ES12** (`sys_es_latest_script`) per resource for modern JS.
- If the provisioner is not installed (`sn_whoami` → `provisioner_installed: false`),
  a scoped create is refused with install guidance — import
  `provisioner/update_set.xml` once (see `provisioner/README.md`).

## Naming

- Tables/fields: **short names** — ServiceNow adds the scope prefix
  (`task` → `x_vendor_app_task`). Never pass the full prefixed name (double-prefix).
- Roles: `x_vendor_app.<role>`. Script Includes: PascalCase + `Service`.

## Verify after every create

The app re-queries each created record and confirms `sys_scope` + `sys_updated_on`
(verify-after-op). Treat an unverified result as a failure, not a success — report it.

## Never

- Never create a scoped record via raw Table API (it lands in Global).
- Never use the scope **string** where a sys_id is required.
- Never surface credential/secret values — connection **aliases** only.
- Never claim a build works without executing it and capturing evidence.
