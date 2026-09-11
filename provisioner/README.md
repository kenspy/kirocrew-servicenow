# ServiceNow Developer — Provisioner (instance-side artifact)

This folder holds the **ServiceNow-side** artifact the app installs on your instance
**once**. It is a **global-scope Scripted REST API** that lets the agent create
records in the *correct scope and update set*, which a stateless external Table API
call cannot do reliably.

## Why it exists

Creating a record in a scoped application via the plain Table API always lands it in
**Global** scope — a ServiceNow platform limitation. The reliable path is to run
`gs.setCurrentApplicationId(SCOPE_ID)` (and set the update set) **server-side, in one
execution context**, then insert. That is exactly what this Scripted REST resource
does. Reads and updates to existing records do NOT need it and go through the Table
API directly.

## What gets installed

- **Scripted REST API** — name `provisioner`, namespace `x_kcrew_snd`
  (global scope). Full path: `/api/x_kcrew_snd/provisioner/provision`.
- **Resource** — `POST /provision`, script = [`resource_provision.js`](./resource_provision.js).
  Enable **"Requires ES latest features" (ES12)** on the resource.

## Contract

Request body:
```json
{
  "records": [ { "table": "x_myapp_thing", "data": { "name": "X" } } ],
  "scope_sysid": "521d65bf1b1234567890abcdef012345",
  "update_set_sysid": "0123456789abcdef0123456789abcdef"
}
```
- `scope_sysid` — a **`sys_scope` sys_id** (NOT the `x_...` scope string). Optional.
- `update_set_sysid` — a **`sys_update_set` sys_id**. Optional.
- Both optional: omit to create under the caller's current context.

Response:
```json
{ "result": [
  { "table": "x_myapp_thing", "sys_id": "…", "scope": "…", "update_set": "…" }
] }
```
Per-record `error` is set instead of `sys_id` when that record could not be created;
the app's caller then marks it unverified.

## Install (import once)

1. In your instance: **System Update Sets → Retrieved Update Sets → Import Update Set
   from XML**, and upload [`update_set.xml`](./update_set.xml).
2. Open the imported set, **Preview**, then **Commit**.
3. Verify: **System Web Services → Scripted REST APIs → ServiceNow Developer
   Provisioner** exists with the `provision` resource, and ES12 is enabled on it.
4. The app's `sn_whoami` will now report `provisioner_installed: true`, and scoped
   creates via `sn_record`/`sn_bulk` will route through it automatically.

The importing user needs rights to create Scripted REST APIs (typically `admin`).

## Proven constraints (carried from the reference project)

- **One API, many resources** — add resources to this one API; do not create an API
  per component. Keep each resource body within the ~50KB script limit; split helpers
  into additional resources if it grows.
- **SCOPE_ID is a sys_id**, never the scope string.
- **ES12 enabled** per resource (`sys_es_latest_script`).
- **verify-after-op** — the caller re-queries each created record and confirms
  `sys_scope` + `sys_updated_on`; you do not need to do anything for that here.
- Context (scope + update set) is **always restored**, even on error.

## Regenerating / editing

Edit `resource_provision.js`, paste it into the resource's script field on a dev
instance, then re-export the update set (**Update Set → Export to XML**) and replace
`update_set.xml` here. Keep the namespace `x_kcrew_snd` and resource path stable — the
app's caller targets `/api/x_kcrew_snd/provisioner/provision`.
