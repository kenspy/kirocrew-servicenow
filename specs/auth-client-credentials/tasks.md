# Tasks — OAuth Client Credentials auth

Ordered, incremental, verifiable. Builds on approved `requirements.md` + `design.md`.
Hard cutover: the `oauth`/refresh-token grant is removed; only
`client_credentials` and `basic` remain. Host memory is tight — run the targeted
pytest subset per task, the full suite only at T9.

Decision taken (design §8): **Get token chains a `whoami` read** for an
end-to-end signal (trivial to trim to exchange-only later).

## T1 — Auth: add ClientCredentialsAuth, remove OAuthAuth ✅
- [x] In `backend/shared/servicenow/auth.py`, add `ClientCredentialsAuth` mirroring `OAuthAuth`'s cache/expiry/`invalidate()` contract but with `grant_type=client_credentials`, params `{grant_type, client_id, client_secret}`, no `refresh_token` read/stored; missing `access_token` → `AuthError("token_client_credentials", ...)`.
- [x] Delete `OAuthAuth` entirely.
- [x] Rewrite `build_auth()` to route only: `client_credentials` (+id+secret) → `ClientCredentialsAuth`; else user/pass → `BasicAuth`; else `AuthError`. Remove all `refresh_token` params.
- _Verify_: `python -m py_compile backend/shared/servicenow/auth.py` ✅

## T2 — Config: kind values ✅
- [x] `backend/shared/config.py`: `AuthConfig.kind` valid values are now `"client_credentials" | "basic"` (drop `"oauth"`); default is `client_credentials`. No new secret fields; `to_dict()` unchanged (returns `auth.kind` + `auth.client_id` only).
- _Verify_: py_compile ✅

## T3 — Container: probe + acquire_token ✅
- [x] `backend/container.py`: `_client_for`/`_client` pass `kind`+`client_id`+resolved `client_secret` into `build_auth` (no refresh_token).
- [x] `test_connection(...)` grant-aware: `basic` → cheap read; `client_credentials` → build `ClientCredentialsAuth`, `header()` forces the exchange, then a `whoami`/sys_user read; returns safe `{ok, message}` — never the token. refresh_token handling removed.
- _Verify_: py_compile ✅

## T4 — Routes: grant-aware /instances/test, drop refresh_token ✅
- [x] `backend/routes.py`: `POST /instances/test` delegates to the grant-aware container `test_connection`. `register_instance` / secrets writing drops `refresh_token`; accepts `client_secret`; defaults `auth_kind` to `client_credentials`. Responses stay secret-free/fail-soft. (Instances service `register()` default also updated.)
- _Verify_: py_compile; `register_routes(ctx)` still returns the route list ✅

## T5 — Backend tests ✅ (see note)
- [x] Deleted OAuth-refresh tests in `test_auth.py`; added `ClientCredentialsAuth` tests (acquire+cache+re-acquire via fake fetcher; missing access_token → AuthError; secret not leaked; no refresh consulted) and `build_auth` routing tests (client_credentials / basic / missing-secret / no-creds).
- [ ] Dedicated `/instances/test` route test (auth_kind=client_credentials) — NOT added; the grant-aware exchange is covered at the auth layer, and no route test existed for the old probe either. Follow-up if we want route-level coverage.
- _Verify_: `pytest backend/shared/servicenow/test_auth.py backend/domains/instances -q` green ✅

## T6 — UI: InstanceForm grant-aware ✅
- [x] Auth `<select>` = `client_credentials` → "OAuth 2.0 (Client Credentials)", `basic` → "Basic Auth" (oauth option + refresh-token field removed).
- [x] Fields by kind: client_credentials → Client ID + Client secret (blank=keep on edit); basic → Username + Password.
- [x] Primary action grant-aware: basic → **Test connection**; client_credentials → **Get token**. Result pill shows ✓/✕ message.
- [x] Default `auth_kind` for a new instance = `client_credentials`.

## T7 — UI: edit pre-fill + switcher ✅
- [x] `EditTarget`/row pass `auth_kind`+`client_id`; refresh_token remnants removed. Switching Auth kind swaps fields + button label.

## T8 — Build + deploy UI ✅
- [x] esbuild `src/App.tsx` → `dist/index.mjs`; copied to installed copy `~/.kiro/crew/apps/servicenow/ui/dist/`.

## T9 — Full verification ✅ (restart pending user)
- [x] Full backend suite: `pytest backend -q` → **76 passed**.
- [ ] Backend route changes need a **gateway restart** (user-run) to dispatch; UI is a reload. — PENDING user `kirocrew restart`.

## Notes
- No Authorization Code, no password grant, no in-ServiceNow OAuth setup (Non-goals).
- ServiceNow prerequisite to document in README later: the instance's OAuth app must have Client Credentials enabled with a fixed user (Tokyo+).
- Secrets remain write-only in `secrets.json` (chmod 600), never returned.
