# Getting started

Connect the app to a ServiceNow instance and run your first agent task.

## 1. Register an instance

Open the **Instances** card on the dashboard and click the **+** button.

- **Name** — a label you'll recognize (e.g. `PDI (dev401046)`).
- **Instance URL** — your full ServiceNow URL, e.g. `https://dev401046.service-now.com/`.
- **Credentials** — a user with the roles the agents need (read-only agents need read access; the admin agent needs write).

Click **Test** before saving. A green result means the app reached the instance and authenticated.

## 2. Set the active instance

Agents operate on the **active** instance. If you have more than one registered, use the instance's menu to set which one is active. The CRUD badges (`C R U D`) show the permissions granted to agents on that instance.

## 3. Talk to an agent

The **Agents** card lists the specialists:

- `servicenow-assistant` — read-only Q&A and lookups.
- `servicenow-admin` — write operations (create/update records).
- `servicenow-architect` — design and review.

Click an agent's chat button to open a session. State what you want in plain language — the agent picks the right tool.

## 4. Watch the activity log

Every write the agents make is recorded in the **Activity log** at the bottom of the dashboard: when, which instance, the operation, the table, and the outcome. Use the filters to narrow by operation, outcome, or date.
