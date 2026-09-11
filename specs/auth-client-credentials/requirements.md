# Requirements — OAuth Client Credentials auth

## Context

The app's v1 instance auth shipped two kinds: OAuth (with a manually-pasted
refresh token) and Basic. The refresh-token path has a real onboarding gap — the
user must obtain a refresh token out-of-band and paste it, and there is no
in-app way to acquire one. This spec closes that gap for the **headless
service-identity** case by adding the **OAuth 2.0 Client Credentials** grant,
which needs no user login and no refresh token at all.

This spec is intentionally scoped to **Client Credentials only**. Authorization
Code (act-as-a-user, refresh-token based) is explicitly deferred to a later
spec; Basic auth stays as-is.

## Grant model (target state)

| Grant | Status after this spec | Credentials | Primary action in the form |
|---|---|---|---|
| **Client Credentials** — form label **"OAuth 2.0 (Client Credentials)"** | **NEW — added here** | client_id, client_secret | **Get token** (exchange → validate) |
| Basic — form label **"Basic Auth"** | unchanged | username, password | **Test connection** (cheap read) |
| OAuth refresh-token (legacy v1) | see R7 | client_id, client_secret, refresh_token | (unchanged / decision) |
| Authorization Code | **deferred** — not in this spec | — | — |

## Requirements

### R1 — Client Credentials as a selectable auth kind
- The instance form's **Auth** selector offers the option labelled **"OAuth 2.0 (Client Credentials)"** (stored value e.g. `client_credentials`). The label names the grant explicitly — not a bare "Client Credentials" — so a future **"OAuth 2.0 (Authorization Code)"** option reads consistently alongside it.
- This option replaces the old generic **"OAuth 2.0"** entry (which implied the manual refresh-token path); see R7 for the legacy path's disposition.
- Selecting it shows exactly the fields the grant needs: **Client ID** and **Client secret**. No refresh-token field, no username/password.
- client_id is stored as non-secret config (returned by `GET /instances`, pre-filled on edit, like today). client_secret is a secret: write-only, stored in `secrets.json` (chmod 600), never returned, "blank = keep" on edit.

### R2 — Token acquisition (the "Get token" action)
- The app acquires an access token by POSTing to the instance's `/oauth_token.do` with `grant_type=client_credentials` + client_id + client_secret (form-encoded, per ServiceNow's OAuth token endpoint).
- On success it receives an access token (+ `expires_in`) and no refresh token — by design for this grant.
- The acquired access token is cached and reused for subsequent API calls until near expiry, then re-acquired automatically (the app never needs a human to re-auth).

### R3 — Per-grant form action (replaces one-size Test connection)
- The form's primary action is **grant-aware**:
  - **Basic Auth** → **Test connection**: performs a cheap authenticated read; pass/fail as today.
  - **OAuth 2.0 (Client Credentials)** → **Get token**: performs the client-credentials exchange; success = credentials valid (optionally followed by a cheap read / `sn_whoami` to prove the token works end to end).
- The button label and behavior switch with the selected Auth kind. A single generic "Test connection" for all grants is removed.
- Result surfaces clearly: success (✓ + optional identity/whoami summary) or a distinct, readable failure (invalid_client, invalid grant config, network) — fail-soft, no raw stack traces.

### R4 — Backend token exchange + validation route
- A backend route performs the client-credentials exchange server-side (secrets never reach the browser). It returns only pass/fail + a safe summary (e.g. token acquired, expires_in, whoami identity), never the token itself.
- Reuses the existing container credential resolution (`_secret()` reading env or `secrets.json`) so probe-before-save and saved-instance paths share one implementation.

### R5 — Runtime use by tools (client that self-refreshes)
- The ServiceNow client, when an instance's auth kind is Client Credentials, obtains and refreshes access tokens via the client-credentials grant transparently on each call (respecting `expires_in`, refreshing before expiry).
- This is invisible to the sn_* tools: they call as today; only the token acquisition strategy differs by auth kind.
- All existing gates are unchanged and still apply on top: instance per-op CRUD permission → global write_mode → writable-table allowlist for writes; read gate for reads.

### R6 — sn_whoami / connection status reflect the grant
- `sn_whoami` and the per-instance StatusDot work for Client Credentials instances: green when a token can be acquired and a read succeeds; a distinct state when the token exchange fails (invalid_client) vs read disabled vs network — surfaced calmly.

### R7 — Disposition of the legacy manual refresh-token path
- DECISION NEEDED (call out in Design): either (a) keep the existing OAuth refresh-token kind as-is for backward compatibility, or (b) treat Client Credentials as the recommended OAuth path and mark the manual refresh-token entry legacy/hidden. No Authorization Code work either way.

## Non-goals (explicitly out of scope)
- **Authorization Code** grant and any browser-lane token capture — deferred to a separate spec.
- **Password (ROPC)** grant — rejected (deprecated).
- Automatic OAuth Application Registry setup inside ServiceNow — the user still registers the OAuth app on the instance and enables the client-credentials grant on it; the app only consumes the resulting client_id/secret.
- Per-user identity / act-as-user semantics — Client Credentials authenticates as the OAuth app's configured user, not an interactive user.

## Constraints / notes to carry into Design
- ServiceNow Client Credentials requires a **fixed user** configured on the OAuth entity and is **version-dependent** (Tokyo+). Design should state the prerequisite and surface a clear failure if the instance's OAuth app isn't configured for this grant.
- Token endpoint: `https://<instance>.service-now.com/oauth_token.do`, `grant_type=client_credentials`.
- Keep the three-gate write model and read gate exactly as v1 — this spec only changes how an access token is obtained, not authorization.
- Backend stays dependency-free (stdlib urllib), consistent with the existing client/auth layer.

## Acceptance
- A user can register/edit an instance with Auth = Client Credentials, entering only client_id + client_secret.
- Clicking **Get token** exchanges and reports success/failure without exposing the token.
- sn_* tools operate against a Client Credentials instance with tokens acquired and refreshed automatically.
- Basic-auth instances retain **Test connection**; the form shows the correct action per auth kind.
