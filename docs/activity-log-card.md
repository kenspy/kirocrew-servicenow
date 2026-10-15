<!--
group: Getting started
order: 5
-->

# Activity log

The **Activity log** is the audit trail of every write this app made to your
ServiceNow instances. It records what changed, where, and whether it succeeded
— so there is always a reviewable history of agent actions.

## What it shows

Each row is one operation, with these columns:

- **When** — the timestamp of the operation. Click the arrow at the start of a
  row to expand it for more detail.
- **Instance** — which registered instance the operation ran against.
- **Op** — the operation type: **create**, **read**, **update**, or **delete**.
- **Table** — the ServiceNow table affected (e.g. `incident`, `kb_knowledge`).
- **Scope** — the application scope, when the operation was scoped.
- **Update set** — the update set the change was captured into, when applicable.
- **Outcome** — **success** or a failure, so you can spot anything that didn't
  land.

The count badge next to the title shows how many entries match the current
filters.

## Filtering

Controls above the table narrow what's shown:

- **all ops** — filter to a single operation type (create / read / update /
  delete).
- **all outcomes** — filter to successes or failures only.
- **filter table…** — type to match a table name.
- **from / to** date pickers — restrict to a date range.

## Purpose

The Activity log is for **accountability and troubleshooting**:

- Confirm an agent actually performed (or did *not* perform) a change.
- Trace what happened on an instance over a time window.
- Catch failed operations and see which table/scope they touched.
