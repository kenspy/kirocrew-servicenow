# Design — OAuth Client Credentials auth

Builds on the approved Requirements (this folder's `requirements.md`). Scope:
add the **OAuth 2.0 (Client Credentials)** grant, make the form action
grant-aware, and keep everything else (three-gate writes, read gate) unchanged.

## 1. Auth layer — `backend/shared/servicenow/auth.py`

Today: `BasicAuth`, `OAuthAuth` (refresh-token grant), and `build_auth()` that
routes on `kind`. Token acquisition is stdlib-only with an injectable
`token_fetcher` for tests; secrets never appear in logs or exceptions.

### 1.1 New `ClientCredentialsAuth`
A third auth provider, parallel to `OAuthAuth`, honoring the SAME contract so the
client and 401-retry path treat it identically:
- `header() -> "Bearer <token>"` — acquires/caches an access token, refreshing before expiry (reuse the `_fresh()` / `_expires_at` / `skew_seconds` pattern verbatim).
- `invalidate()` — drop the cached token so the next `header()` re-acquires (used on 401 retry).
- Constructor: `(instance_url, client_id, client_secret, *, token_fetcher, clock, skew_seconds)`. No `refresh_token`.
- Token request params: `{grant_type: "client_credentials", client_id, client_secret}` POSTed to `<instance>/oauth_token.do` via the shared `token_fetcher`.
- Response handling mirrors `OAuthAuth._refresh()`: read `access_token` (error `AuthError("token_client_credentials", ...)` if absent), set `expires_in` (default 1800). There is **no** `refresh_token` in the response — do not expect or store one.

### 1.2 `build_auth()` routing
Extend the dispatcher to recognize exactly two kinds (no `oauth`/refresh):
- `kind == "client_credentials"` and `client_id` and `client_secret` → `ClientCredentialsAuth`.
- else `username`/`password` → `BasicAuth`.
- else `AuthError`.
The `kind` string is the stored `AuthConfig.kind` (§3).

## 2. Config model — `backend/shared/config.py`
- `AuthConfig.kind` gains `"client_credentials"` as a valid value (currently `"oauth" | "basic"`). `client_id` field already exists and is reused (non-secret).
- No new secret fields on the dataclass — `client_secret` continues to resolve at call time from secure storage (`_secret()` reading env or `secrets.json`), exactly as the other secrets do. `to_dict()` unchanged (still returns `auth.kind` + `auth.client_id`, never secrets).

## 3. Container — `backend/container.py`
- `_client_for(instance)` / `_client()` build the auth provider via `build_auth(kind=inst.auth.kind, client_id=inst.auth.client_id, client_secret=_secret(...), ...)`. Adding the new kind requires no change here beyond passing `kind` through (already does) — routing lives in `build_auth`.
- `test_connection(...)` (probe-without-save) and the saved-instance path both already funnel through `build_auth`; extend the probe signature to accept the new kind so a `client_credentials` probe exchanges a token without saving.
- New method `acquire_token(...)` (or reuse `test_connection`) for the "Get token" action: build a `ClientCredentialsAuth` from the supplied/looked-up creds, call `header()` once to force an exchange, and return a SAFE summary `{ok, expires_in?, whoami?}` — never the token. Optionally chain a `whoami()` read (Requirements R3, decision below).

## 4. Backend routes — `backend/routes.py`
- Reuse the existing `POST /instances/test` route, made grant-aware:
  - `auth_kind == "basic"` → cheap authenticated read (today's behavior).
  - `auth_kind == "client_credentials"` → token exchange via `acquire_token`; return `{ok, message, expires_in?}`.
- Registration (`POST /instances`) already stores `auth_kind` + `client_id` and writes secrets write-only; it accepts `client_secret` for the new kind with no shape change.
- All responses stay fail-soft and secret-free (return `expires_in` and a whoami identity string at most, never the access token).

## 5. UI — `features/instance-switcher/InstanceForm.tsx`
- **Auth** `<select>` options become:
  - `client_credentials` → label **"OAuth 2.0 (Client Credentials)"**
  - `basic` → label **"Basic Auth"**
  (the generic `"oauth"` option is removed from the selector — see §6 for existing instances).
- Field visibility by `auth_kind`:
  - `client_credentials` → **Client ID**, **Client secret** (`blank = keep` on edit). No refresh-token field.
  - `basic` → **Username**, **Password**.
- **Primary action is grant-aware** (Requirements R3):
  - `basic` → button labelled **"Test connection"** → `POST /instances/test` (read probe).
  - `client_credentials` → button labelled **"Get token"** → `POST /instances/test` (token exchange). Result pill: ✓ with `expires_in` (+ optional whoami), or a distinct readable failure (`invalid_client`, grant-not-enabled, network).
- Edit pre-fill (already wired this session): `auth_kind` + `client_id` come back from `GET /instances` and populate the form; `client_secret` stays blank with "blank = keep".

## 6. Legacy refresh-token path (Requirements R7 — DECIDED: hard cutover)
The app is unreleased, so we do NOT carry a legacy. The `oauth`/refresh-token
grant is **removed entirely**:
- Delete `OAuthAuth` from `auth.py` and its `oauth` branch from `build_auth()`. `build_auth` recognizes only `client_credentials` and `basic`; any other/absent kind raises `AuthError`.
- Remove the `refresh_token` field/handling from the form, container probe, and registration route.
- `AuthConfig.kind` valid values become `"client_credentials" | "basic"` (drop `"oauth"`).
- Delete the OAuth-refresh tests; replace with the Client Credentials tests (§7). No migration path is needed — nothing has shipped.

## 7. Testing (stdlib, injectable fetcher — no network)
- `ClientCredentialsAuth`: `header()` acquires a token via a fake `token_fetcher`, caches until `expires_at - skew`, re-acquires after; missing `access_token` raises `AuthError`; no `refresh_token` consulted.
- `build_auth`: `kind="client_credentials"` with creds → `ClientCredentialsAuth`; missing secret → falls through / errors as specified.
- Route: `POST /instances/test` with `auth_kind="client_credentials"` returns `{ok:true, expires_in}` on a fake successful exchange and a safe failure on `invalid_client`; asserts the token is never in the payload.
- Regression: existing Basic tests stay green. (OAuth-refresh tests are deleted per §6.)
- Run targeted: `pytest backend/shared/servicenow/test_auth.py backend/domains/instances -q` (host memory is tight — avoid the full suite until the end).

## 8. Open decision to confirm before Tasks
- **"Get token" depth**: token-exchange-only, or also chain a `whoami` read to prove the token authorizes an API call end to end (slightly slower, stronger signal). (R7 is decided — hard cutover, §6.)

## Non-goals (unchanged from Requirements)
Authorization Code grant, password grant, in-ServiceNow OAuth app setup,
act-as-user semantics. This spec only adds how an access token is obtained for
the Client Credentials grant; authorization gates are untouched.
