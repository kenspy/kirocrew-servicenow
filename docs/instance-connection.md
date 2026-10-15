<!--
group: Instance
order: 1
-->

# Connection

The **Connection** tab is where you tell the app how to reach a ServiceNow
instance and what it is allowed to do there. Open it by clicking the **`+`** on
the Instances card (to register) or by clicking an existing instance row (to
edit).

## Walkthrough

1. **Name** — a short label for the instance, e.g. `dev` or `prod`. This is
   only how *you* identify it in the UI; it is not sent to ServiceNow.
2. **Instance URL** — the full base URL of the instance, in the form
   `https://xxxxxx.service-now.com`. This is where every API call is sent.
3. **Auth** — choose how the app authenticates:
   - **OAuth 2.0 (Client Credentials)** — the recommended path. The app
     exchanges a **Client ID** and **Client secret** for a token. No user
     password is stored.
   - **Basic Auth** — a **Username** and **Password**. Simpler, but sends
     credentials on every call; prefer OAuth where you can.
4. **Credentials** — fill the fields the chosen auth needs:
   - OAuth: **Client ID** and **Client secret**.
   - Basic: **Username** and **Password**.
   A saved secret shows as a masked value (dots). Leaving the mask untouched on
   a later edit keeps the existing secret; typing a new value replaces it.
5. **Permissions** — the four CRUD toggles that gate what this instance may do:
   - **create** — allow inserting new records.
   - **read** — allow reading/querying records. Turning this off makes the
     instance effectively look-but-can't; most work needs it on.
   - **update** — allow modifying existing records.
   - **delete** — allow removing records. Leave off unless you specifically
     need it — it is the most destructive operation.

   These permissions are the real safety gate. Even a write-capable agent
   cannot perform an operation the instance has toggled off.

6. **Get token / Test connection** — probe the credentials **without saving**.
   For OAuth this is labeled **Get token** (it fetches an access token); for
   Basic it is **Test connection**. Use it to confirm the instance is reachable
   and the credentials are valid before saving.
7. **Save** — register (or update) the instance. New instances are saved
   **inactive**; activate deliberately from the editor header once the token
   verifies.

## What each permission really controls

The CRUD toggles map directly onto what tools can do on this instance:

- With only **read** on, the instance is safe for investigation and reporting —
  nothing can be changed.
- Add **create** and **update** when you want agents to make changes (open
  incidents, update records, add work notes).
- **delete** is deliberately separate so you can grant write access without
  granting the ability to destroy records.

## Managing an existing instance

When editing, the header also offers **Set active** / **Deactivate**, and the
footer has a **Delete** button that removes the instance and its stored secrets.
