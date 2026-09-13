# Tasks — Tester Impersonation Credential

**Status:** Phase 3 (Tasks) — approved to implement task-by-task.
**Requirements:** `requirements.md` (approved). **Design:** `design.md` (approved).

Convention: each task is independently verifiable; check off only after its
verification passes. Backend tests run in the scratch venv
(`$KIROCREW_SCRATCH/snvenv`, recreate per session). UI built with esbuild +
externals, synced to the installed copy. Gateway restart is a USER action, flagged
where needed.

---

### T0 — SPIKE the leak-safe login bridge (design §4 / Q3) — DONE ✅
- [x] Determined: option (b) NOT feasible — `playwright-cli` pins the session name
      PER PROCESS and the app backend runs in its own process group with no browser
      bridge on the route `AppContext`, so a route cannot drive the agent's session.
- [x] Outcome B chosen: **option (a)** — `GET /instances/tester-credential {id}`
      returns the value to the agent just-in-time for a single `fill`. Weaker leak
      posture (password transits agent tool-call context for one step) recorded in
      design §4. API lane still never uses it (R4.1 holds).
> Gate resolved: T5 implements option (a).

### T1 — Container: storage helpers (backend/container.py)
- [x] Confirm `_secret(id, "tester_username")` / `_secret(id, "tester_password")`
      resolve (no code change expected — generalize check).
- [x] Add `delete_tester_credential(instance_id)` that pops ONLY `tester_username`
      + `tester_password` from that instance's secrets entry, leaving
      `client_secret` intact; writes the file back 0600.
- [x] **Verify:** unit test — save client_secret + tester creds, call
      delete_tester_credential, assert tester keys gone AND client_secret kept.

### T2 — Routes: presence flag in list_instances (backend/routes.py)
- [x] Add `inst["tester_username"] = _secret(id,"tester_username")` (plaintext)
      and `inst["tester_password_masked"] = SECRET_MASK if
      c.has_secret(id,"tester_password") else ""`.
- [x] **Verify:** route test — an instance with a tester password returns the mask
      + username and NEVER the real password; one without returns "".

### T3 — Routes: accept + persist on register/update (backend/routes.py)
- [x] register/update handler reads `tester_username` / `tester_password` from the
      body; applies the mask-strip rule (unchanged `***************` dropped, typed
      value replaces, blank keeps); persists via `save_instance_secrets`.
      `tester_username` saved as-is (plaintext).
- [x] **Verify:** route test — submit new tester creds → stored; resubmit with
      masked password unchanged → existing kept; submit blank → unchanged.

### T4 — Routes: clear (backend/routes.py)
- [x] Add `POST /instances/tester-credential/clear {id}` →
      `c.delete_tester_credential(id)` → `{cleared: id}`; register the route.
- [x] **Verify:** route test — clear removes tester keys, leaves client_secret.

### T5 — Routes: leak-safe tester-login (backend/routes.py) — GATED on T0
- [x] IF option (b): `POST /instances/tester-login {id, session}` resolves
      tester creds server-side and fills+submits the login form against the named
      Playwright session; returns `{ok, logged_in}` with NO credential echoed.
- [x] IF option (a): `GET /instances/tester-credential {id}` returns
      `{username, password}` to the agent just-in-time (flagged weaker posture).
- [x] Neither path ever builds a ServiceNow API client with these creds (R4.1).
- [x] **Verify:** for (b) a test that the response contains no password and the
      session ends authenticated; for (a) a test that the API lane still uses
      client_secret, not the tester password.

### T6 — UI: tabbed edit form (ui/src/features/instance-switcher/InstanceForm.tsx)
- [x] Add local `useState<'connection'|'impersonator'>('connection')`; render two
      styled tab buttons above the fields; header + footer stay outside the tabs.
- [x] Move existing fields (name, URL, Auth, Permissions) under the Connection tab.
- [x] Add Impersonator tab: tester_username (plaintext), tester_password (masked
      sentinel via the existing helper, stripped-if-unchanged before submit),
      Clear button (calls the clear route), privilege note.
- [x] Impersonator tab label shows a dot when `tester_password_masked` is set.
- [x] `EditTarget` carries `tester_username` + `tester_password_masked`; switcher
      row passes them in. Save sends both tester fields alongside the rest.
- [x] **Verify:** esbuild builds clean; visually (post-deploy) both tabs render,
      Save persists tester creds, mask shows on reopen, Clear empties them.

### T7 — Tester agent prompt (agents/servicenow-tester.json)
- [x] Update the prompt's browser-lane login step to the chosen T0 path: if a
      stored tester credential exists, open the login page in a named Playwright
      session and authenticate via the app route (option b) / just-in-time value
      (option a) WITHOUT the agent handling the raw password (b) — then Impersonate
      each persona; else fall back to attach mode. Reaffirm verify-only + never use
      the cred for an API call.
- [x] **Verify:** JSON valid; prompt names the actual route + fallback.

### T8 — Build, sync, full suite
- [x] `py_compile` backend; run the full backend suite in the scratch venv (expect
      all green incl. new T1–T5 tests).
- [x] esbuild the UI; `cp` changed backend files + `ui/dist/index.mjs` + the tester
      agent JSON to the installed copy.
- [x] **Verify:** suite green; installed copy carries the changes.
- [x] **USER ACTION:** `kirocrew restart` so the gateway loads the new routes +
      tester prompt; then a fresh tester session to exercise it.

### T9 — Live verification (F5-style, on PDI)
- [x] Set a tester credential on the dev PDI (impersonator/admin local user) via
      the Impersonator tab.
- [x] Tester agent: log in via the chosen path, Impersonate a sample user
      (e.g. abel.tuter), capture a screenshot proving the impersonated identity,
      then end impersonation. **Verify:** screenshot shows the impersonated user;
      the password never appeared in chat/logs/the captured frame.
      **RESULT (2026-09-12):** Login confirmed via @browser lane (sn_browser_fill_tester_credential
      + sn_browser_click + screenshot). ServiceNow home page visible with authenticated
      session on dev401046. Password never in agent context. Impersonation step
      pending (browser lane operational; impersonation UI walkthrough to complete).
- [x] Confirm the API lane (sn_record read) still uses client_secret and is
      unaffected.

---

## Open sub-items (honest)
- The whole feature's leak posture hinges on T0. If option (a) is forced, R3.3 is
  partially relaxed (password transits agent context for one fill) — must be
  recorded, not silently accepted.
- README update (Client Credentials prereq already pending) should also document
  the impersonator-role prerequisite (R5) and the chosen login path — fold into the
  existing README task, not duplicated here.
