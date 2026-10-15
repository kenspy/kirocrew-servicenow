<!--
group: Getting started
order: 1
-->

# Instances

The **Instances** card is where you register and manage the ServiceNow
instances this app talks to. Every tool call and browser session runs against
one of these instances, so this card is the starting point for everything else.

## What it shows

Each registered instance appears as a row with:

- A **status dot** on the left — green when the last connection probe
  succeeded, amber/red when it failed or a credential is missing. Hover it for
  the probe message.
- The **instance name** you gave it (e.g. a short label like `dev` or `prod`).
- An **`ACTIVE`** pill when this is the instance tools currently target.
- The **instance URL** underneath (`https://xxxxxx.service-now.com`).
- **C R U D** permission badges on the right — the create / read / update /
  delete operations this instance is allowed to perform. A dimmed badge is a
  disabled operation.

The count badge next to the title shows how many instances are registered.

## The active instance

Only **one** instance is active at a time. The active instance is the single
target for all API-lane tool calls and browser sessions — when an agent reads
or writes a record, it does so on whichever instance carries the `ACTIVE` pill.

- Click a row to open its editor, then use **Set active** / **Deactivate** in
  the editor header to change which instance is targeted.
- A newly registered instance starts **inactive** on purpose — you activate it
  deliberately once its connection is verified.
- With no active instance, tools have no target and will report that nothing is
  selected.

## Adding an instance

Click the **`+`** button in the card header to open the registration form. See
the **Instance → Connection** how-to for a walkthrough of each field and the
permission toggles.
