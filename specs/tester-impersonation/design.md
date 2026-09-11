# Design — Tester Impersonation Credential

**Status:** Phase 2 (Design) — awaiting approval before Tasks.
**Requirements:** `specs/tester-impersonation/requirements.md` (approved).

Grounded in the real code: secrets live in `secrets.json` as
`{ "<instance_id>": { "<key>": "<value>", ... } }`; `_secret(instance_id, key)`
reads one; `has_secret(instance_id, key="client_secret")` reports presence;
`save_instance_secrets(instance_id, secrets: dict)` merges; `delete_instance_secrets`
removes the whole entry; `list_instances` injects a `secret_masked` sentinel.

## Resolving the open questions

- **Q1 (credential type):** username + password only for this spec. A future
  browser-login OAuth is explicitly out of scope (noted, not built).
- **Q2 (storage shape):** SAME `secrets.json`, SAME instance-id entry, TWO new
  keys — `tester_username` and `tester_password`. NO new field on the `Instance`
  dataclass and NO value in `config.json`; the model carries only a presence flag
  computed at list time (mirrors how `client_secret` is handled). This keeps the
  impersonator credential structurally identical to existing secrets.
- **Q3 (how the password reaches the browser step without leaking):** an app-side
  **login-fill route** performs the credentialed typing so the raw password never
  enters the tester agent's context (option (b) from discussion). See §4.

## 1. Storage & container

### 1.1 secrets.json keys
Under each instance id, alongside `client_secret` / `username` / `password`:
```
"<instance_id>": {
  "client_secret": "...",      # API lane (Client Credentials) — unchanged
  "tester_username": "admin",  # NEW — browser-lane impersonator login
  "tester_password": "..."     # NEW — browser-lane impersonator login
}
```
`tester_username` is stored in the same file for locality, but it is NOT secret
(returned to the UI in plaintext — see §3). `tester_password` is write-only.

### 1.2 Container helpers (backend/container.py)
- Reuse `_secret(instance_id, "tester_username")` / `_secret(instance_id, "tester_password")`.
- Reuse `has_secret(instance_id, "tester_password")` for the presence flag.
- `save_instance_secrets` already merges a dict, so saving `{tester_username, tester_password}`
  is a no-op change to that function.
- `delete_instance_secrets` today removes the WHOLE instance entry. Add a
  narrower `delete_tester_credential(instance_id)` that pops only
  `tester_username` + `tester_password`, leaving `client_secret` intact (R2.3 —
  clearing the tester cred must not nuke the API secret).

## 2. Config / service
No change to the `Instance` dataclass or `config.json`. The tester credential is
secrets-only. `list_instances` gains a presence flag (§3.1). No new domain service
method is required beyond the container helpers; a thin route layer (§4) wires it.

## 3. Routes (backend/routes.py)

### 3.1 list_instances — presence flag
Add, next to the existing `secret_masked`:
```python
inst["tester_username"] = _secret(inst["id"], "tester_username")   # plaintext, not secret
inst["tester_password_masked"] = SECRET_MASK if c.has_secret(inst["id"], "tester_password") else ""
```
The real password is never returned; only the mask sentinel + the (non-secret)
username.

### 3.2 register/update instance — accept the fields
The existing instance create/update route accepts `tester_username` /
`tester_password` in the body and persists them via `save_instance_secrets`,
applying the same mask-strip rule already used for `client_secret`/`password`:
an unchanged `***************` is dropped (keep existing), a typed value replaces,
blank leaves it. `tester_username` (plaintext) is saved as given.

### 3.3 POST /instances/tester-credential/clear — clear (R2.3)
`{ "id": "<instance_id>" }` → `c.delete_tester_credential(id)` → `{cleared: id}`.

### 3.4 POST /instances/tester-login — the leak-safe login-fill (Q3, R3.3, §4)
The route that types the credential into a browser session WITHOUT the raw
password passing through the agent. Body: `{ "id": "<instance_id>", "session": "<playwright-session-name>" }`.
Detail in §4.

## 4. Browser-lane login without leaking the password (the core design)

Requirement tension: the agent must LOG IN with the password, but the raw password
must NOT enter the agent's LLM context (R3.3) and must NEVER touch the API lane
(R4.1).

**Chosen approach — app-side login-fill via a route the agent triggers BY REFERENCE:**
1. The tester agent (browser lane) opens the instance login page in a named
   Playwright session and takes a snapshot to confirm the login form is present.
2. The agent calls `POST /instances/tester-login {id, session}` — it passes the
   instance id and the Playwright session NAME, **not** any credential.
3. The route resolves `tester_username` + `tester_password` from `secrets.json`
   server-side and performs the field fill + submit against that Playwright
   session (driving the same browser the agent is watching), so the password
   string is typed into the page but is only ever held in the ROUTE process — it
   is never returned to the agent and never appears in the agent's messages.
4. The route returns only `{ ok: true, logged_in: true }` (or a failure reason
   with NO credential echoed). The agent proceeds to Impersonate from the now
   authenticated session.

> **T0 SPIKE VERDICT (resolved): option (b) is NOT feasible on the current
> platform — falling back to option (a).**
> Findings: `playwright-cli` addresses sessions by name (`-s=<name>`) AND pins
> `PLAYWRIGHT_CLI_SESSION` PER PROCESS; `playwright-cli list` is scoped to the
> calling process (showed "(no browsers)" from a separate shell while sessions
> existed elsewhere). The app backend runs in its OWN session / process group
> (`start_new_session=True`) with NO browser bridge on the route `AppContext` and
> no knowledge of the agent's session name. So a route process cannot reliably
> drive the tester agent's Playwright session — the cross-process session boundary
> the platform deliberately isolates blocks it. There is no platform primitive to
> bridge a route handler into the agent's browser session.
>
> **Chosen path — option (a), hardened:** the tester agent retrieves the
> credential just-in-time from `GET /instances/tester-credential {id}` and fills
> it into its OWN Playwright session. To minimize exposure, the agent passes the
> value directly as the `fill` argument in a single tool call rather than narrating
> it. LEAK POSTURE (recorded, not silently accepted): the password transits the
> agent's tool-call context for that one step — weaker than (b)'s never-in-agent
> guarantee. It is still NEVER returned in `list_instances`, NEVER used by the API
> lane (R4.1 holds), and the agent is instructed never to echo it into prose, a
> screenshot, or a log. This relaxation of R3.3 is the documented cost of the
> platform not supporting (b).

## 5. UI (ui/src/features/instance-switcher/InstanceForm.tsx)

The edit form is split into two **tabs** — **Connection** | **Impersonator** —
keeping the form short and separating the API service identity from the
browser-lane impersonator login. Tabs are visual grouping only: ONE form, Save
persists all fields regardless of the active tab.

- **Shared (outside the tabs):** the form header (`Edit {name}` + Set active /
  Deactivate) and the footer (Delete / Cancel / Save / Get token). Tab state is
  local `useState<'connection' | 'impersonator'>('connection')` with styled
  buttons — NOT an SDK Tabs component (unverified as exported; same reason we
  hand-roll other form controls).

- **Connection tab (default):** everything the form has today — name, URL, Auth
  (kind dropdown + Client ID/secret or Basic user/pass), Permissions checkboxes.
  Create mode always opens on this tab.

- **Impersonator tab:** `tester_username` (plaintext text input, not secret) +
  `tester_password` (password input using the SAME masked-sentinel helper as
  `client_secret` — mask when set, stripped-if-unchanged before submit) + a
  **Clear** button (`POST /instances/tester-credential/clear`, then reload) + a
  one-line privilege note: "Browser-lane login used to Impersonate end users —
  needs the impersonator or admin role. High privilege; stored write-only."
  Optional; empty by default.

- **Set indicator:** the Impersonator tab label shows a small dot when a tester
  credential exists (driven by the `tester_password_masked` presence flag), so the
  user sees at a glance which instances have one without switching tabs.

- `EditTarget` carries `tester_username` + `tester_password_masked`; the switcher
  row passes them into the edit target (same wiring as `secret_masked`).
- The collapsed list row is UNCHANGED (status dot / name / ACTIVE / CRUD badges;
  no tester-cred indicator on the row) per the user's confirmation.

## 6. Tester agent (agents/servicenow-tester.json)

Prompt updated so the browser-lane login step is explicit:
- If a stored tester credential exists: open the login page in a named Playwright
  session, call the app's tester-login route to authenticate (never handle the
  raw password yourself), then Impersonate each persona.
- Else / SSO / MFA: fall back to attach mode + Impersonate.
- Never use the tester credential for an API call; stay verify-only.

## 7. Safety recap (maps to R4)
- Browser-lane only; API lane keeps using Client Credentials (R4.1). The
  tester-login route is the ONLY consumer of `tester_password`, and it only fills
  a browser field — it never builds an API client.
- Password never returned to client, never in list payload, never rendered into a
  captured screenshot frame (the login frame is filled by the route, and the agent
  is instructed not to screenshot the pre-submit login form) (R2.4, R3.3).
- High-privilege credential; storing it is the user's explicit choice; UI notes it
  (R4.3). ServiceNow audits impersonation.

## 8. Out of scope (unchanged from Requirements)
Browser-login OAuth; SSO-login automation; per-persona passwords; API-lane changes;
cross-instance; ATF authoring.
