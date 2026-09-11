# Design note — stable instance id, delete + rename, secret storage

Revises two assumptions from the original instance-management design:
1. **"the instance name is the key"** — replaced by a stable **uuid4 `id`**; `name`
   becomes a mutable, human-facing label.
2. **secret lookup falls back env → file** — replaced by a **single source**:
   `secrets.json`, keyed by the immutable `id`. The env-var path is removed.

Adds two capabilities the UI was missing: **delete an instance** and **rename**
(now trivial because name is just a label).

## Why
- Name-as-key made rename fragile (move secrets, move env vars, re-point active) and risked collisions. A uuid id decouples identity from label: rename = set `name`; nothing else moves.
- Two-source secret lookup (env then file) is a hidden precedence branch ("why the old secret?"). One source removes that class of bug. `secrets.json` at 0600 is also the stronger at-rest option for a local single-user app vs env vars (which leak via child processes, crash dumps, ps/ /proc, and shell profiles). Env vars' real value is ephemeral CI injection — not this use case.

## Model
- `Instance` gains `id: str` (uuid4, generated at register). `id` is the key everywhere: `config.instances` lookup, `active_instance_id`, secrets.json key, delete/rename/set-active targets.
- `name` is a mutable label (may be edited; uniqueness not required, though the UI can still nudge). `url`, `auth.kind`, `auth.client_id` unchanged.
- `to_dict()` now includes `id` so the UI can address rows by id.

## Config (`shared/config.py`)
- `Instance.id` field (default: generated uuid4 via `field(default_factory=lambda: uuid4().hex)`).
- `active_instance` → **`active_instance_id`** (persisted key renamed; see migration).
- `get_instance(id)`, `set_active(id)`, `remove_instance(id)`, `rename_instance(id, new_name)` all key on id. `remove` promotes the first remaining instance (or clears) if the active one is deleted. `rename` just sets `.name`.
- **Migration on load** (`from_dict`): for any stored instance lacking `id`, generate one; if an old `active_instance` (by name) is present, map it to the matching instance's new id as `active_instance_id`. Also migrate `secrets.json`: move each `{name: {...}}` entry to `{id: {...}}` keyed by the backfilled id. One-time, automatic, best-effort (never crash on a malformed file).

## Secrets (`container.py`)
- `_secret(instance_id, key)` reads **only** `secrets.json` at `_STORE/secrets.json`, keyed by `instance_id`. The env-var (`SND_<NAME>_<KEY>`) branch is removed.
- `save_instance_secrets(instance_id, {...})` keys by id (unchanged mechanism: 0600, write-only, merge).
- On delete: remove the id's entry from `secrets.json`. On rename: secrets untouched (keyed by id, not name) — the whole point.
- Access token stays **in-memory only** on `ClientCredentialsAuth` (re-acquired on expiry); never persisted. Only the client secret is stored.

## Routes (`routes.py`)
- `POST /instances` → returns the new `id`. `POST /instances/active` `{id}`. `POST /instances/permissions` `{id, ...perms}`.
- New: `DELETE /instances/{id}` (or `POST /instances/delete {id}` if the router matches simplest) → `config.remove_instance(id)` + drop secrets + save.
- New: `POST /instances/rename` `{id, name}` → `config.rename_instance(id, name)` + save.
- `GET /instances` items include `id`, `name`, `url`, `auth`, `permissions`, `active` (computed vs `active_instance_id`).

## UI (`features/instance-switcher/`)
- Rows carry `id`; set-active / edit / delete / rename address by id, not name.
- **Name is now editable** in the form (no longer read-only). The form's create-vs-edit is decided by whether an `id` is present, not by `'name' in form`.
- **Delete**: a trash affordance per row (or in the edit form footer) with a confirm step, calling the delete route, then reload.
- `EditTarget` carries `id` + `name` + `auth_kind` + `client_id` + `permissions`.

## Testing (targeted, stdlib)
- Config: add/get/remove/rename by id; remove-active promotes next; rename leaves secrets keyed by id; `from_dict` backfills ids and maps old `active_instance`→`active_instance_id`.
- Container: `_secret` reads only the file (no env); delete drops the secret entry.
- Run: `pytest backend/shared backend/domains/instances -q`, full suite at the end.

## Non-goals
- OS keychain (future upgrade over the 0600 file). No env-var injection (removed; re-add later only as a deliberate, documented mechanism if CI needs it).
