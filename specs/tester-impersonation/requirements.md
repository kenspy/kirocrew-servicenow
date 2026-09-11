# Requirements — Tester Impersonation Credential

**Status:** Phase 1 (Requirements) — awaiting approval before Design.
**Scope owner:** the `servicenow-tester` agent and the instance credential model.

## Problem

The `servicenow-tester` agent does role-based UAT: it exercises newly built
functionality **as** each end-user persona (requester, fulfiller/agent,
manager/approver, stakeholder) through the UI and captures evidence. To become
those personas it uses ServiceNow's native **Impersonate User** feature, which
requires the tester to be logged into the UI as a user holding the `impersonator`
(or `admin`) role.

Today the app stores only a **Client Credentials service identity** per instance,
used by the `sn_*` API lane. That identity is a service account for REST calls; it
is **not** a UI login and cannot drive the browser or impersonate. So the tester
has no credential to log into the UI with, and role-based UAT cannot run
unattended. This spec adds a dedicated **impersonator credential** for the browser
lane.

## Goals

- G1. A tester can log into an instance's UI with a stored **impersonator
  credential** and, via native Impersonate, walk each persona's journey.
- G2. The impersonator credential is **separate** from the Client Credentials
  service identity — different purpose (browser lane vs API lane), different
  storage entry, independently set/cleared.
- G3. Unattended/repeatable UAT is possible (the primary path); **attach mode**
  (borrow the human's live browser) remains the fallback for SSO/MFA instances.
- G4. The credential is high-privilege and is handled safely: never returned to
  the client, never rendered into logs/screenshots, browser-lane only, never used
  by the write-gated API tools.

## Non-goals

- N1. NOT a per-persona password store. ONE impersonator credential per instance;
  personas are reached by Impersonate, not by separate logins.
- N2. NOT a change to the `sn_*` API lane, the Client Credentials identity, or the
  three write gates.
- N3. NOT SSO-login automation. SSO/MFA instances use attach mode; the stored
  credential targets username/password (local) login.
- N4. NOT cross-instance testing; NOT ATF authoring (still deferred).

## Requirements

### R1 — Credential model
- R1.1 Each instance MAY have an optional **tester credential**: `username` +
  `password`, intended for a user with the `impersonator` or `admin` role.
- R1.2 It is stored in `secrets.json` (0600), keyed by the instance **id**, under
  a distinct key from the Client Credentials secret — setting/clearing one never
  affects the other.
- R1.3 It is optional: an instance with no tester credential simply cannot run
  stored-credential UAT (the tester falls back to attach mode or reports it can't).

### R2 — UI: set / update / clear
- R2.1 The instance edit form gains a **Tester credential** section (username +
  password), visually separate from the auth section.
- R2.2 The password uses the same masked-sentinel behavior as other secrets
  (`***************` when set; blank-unchanged keeps it; a typed value replaces;
  the mask is stripped before submit).
- R2.3 A way to **clear** the tester credential (remove it from secrets.json).
- R2.4 The form never displays the real password; `list_instances` reports only a
  presence flag (has-tester-credential), never the value.

### R3 — Tester agent consumption (browser lane)
- R3.1 When a stored tester credential exists, the tester's default path is:
  drive the UI login with it (Playwright), then use **Impersonate User → <persona>**
  for each role, capturing screenshot/GIF evidence per step.
- R3.2 When none exists OR the instance is SSO/MFA, the tester falls back to
  **attach mode** (the user's logged-in browser) and uses Impersonate there.
- R3.3 The credential reaches the browser-lane step without leaking: the password
  is entered into the login field but never echoed into chat, logs, or a captured
  screenshot frame (mask/redact the login frame).

### R4 — Safety
- R4.1 The tester credential is **browser-lane only** — the API lane (`sn_*`) keeps
  using the Client Credentials identity; the impersonator credential is never used
  for an API call.
- R4.2 The tester agent stays **verify-only**: impersonation is to observe/exercise
  journeys, not to mutate data beyond what a test step legitimately performs; it
  does not create/update/delete artifacts.
- R4.3 The credential is high-privilege (admin/impersonator). Storing it is the
  user's explicit choice; the UI notes the privilege level. ServiceNow itself
  audits impersonation events.
- R4.4 On a read-only instance, the tester may still log in + impersonate + observe
  in the UI, but must not use it to circumvent the API write gates.

### R5 — ServiceNow prerequisite (documented, not enforced)
- R5.1 The stored user must hold `impersonator` (or `admin`); on a PDI a local admin
  account is the simplest choice. Documented in the README; not validated by code
  beyond surfacing an Impersonate failure as a test blocker.

## Open questions for Design
- Q1. Credential type: username/password only (this spec), or also allow a
  separate OAuth/token for the browser login later?
- Q2. Does the tester credential belong on the Instance model, or in a parallel
  store addressed by instance id only? (Leaning: same secrets.json, new key;
  Instance dataclass carries only a presence flag, never the value.)
- Q3. How is the credential handed to the browser lane — an app route the tester
  calls to retrieve it just-in-time for the login step, vs. injected another way —
  while keeping R3.3 (no leak) and R4.1 (never to the API lane)?
