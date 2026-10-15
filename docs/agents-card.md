<!--
group: Getting started
order: 2
-->

# Agents

The **Agents** card lists the specialist agent personas this app ships with.
Each one is a role tuned for a different kind of ServiceNow work — you talk to
them in chat, and they operate on your **active** instance using the app's
tools.

## What it shows

Each agent appears as a row with:

- The **agent name** (e.g. `servicenow-assistant`, `servicenow-admin`,
  `servicenow-architect`).
- A **capability badge**:
  - **`READ-ONLY`** — the agent only reads and reports. It will not create,
    update, or delete records.
  - **`WRITE`** — the agent can make changes (create/update records, add work
    notes), subject to the active instance's CRUD permissions.
- A **chat button** on the right that starts a conversation with that agent.

The count badge next to the title shows how many agents are available.

## How capability and permissions interact

The badge is the agent's *posture* — what the agent is designed to do. The real
gate is the **active instance's CRUD permissions** layered underneath. A
`WRITE` agent still cannot update records on an instance whose **update**
permission is turned off. Think of it as two locks: the agent's role, and the
instance's permissions — both must allow an operation for it to happen.

## How to use it

1. Pick the agent whose role fits your task — a read-only assistant for
   investigation and reporting, a write-capable admin for changes, an architect
   for design and structure review.
2. Click its **chat button** to open a conversation.
3. Describe the work. The agent runs against whichever instance is **active**
   in the Instances card, so confirm the right instance is selected first.
