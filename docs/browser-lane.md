# The browser lane

Some ServiceNow work can't be done through the API alone — saving a UI Action, configuring a form, or anything that only exists in the ServiceNow UI. For those, the app drives a real browser session.

## When the browser lane is used

The agent chooses the browser lane automatically when a task needs the ServiceNow UI rather than the Table API. You don't pick it manually; you describe the outcome and the agent routes the work.

## Active vs. saved sessions

- **Active Sessions** — browser sessions running right now. Each shows its ID, the agent, the instance, and how long it's been open.
- **Saved Sessions** — finished sessions with a recorded video and screenshots, so you can review exactly what the agent did step by step.

## Reviewing a session

Open a saved session to watch its video trail and page through its screenshots. This is the audit record for anything the agent did in the UI — useful when you want to confirm a change was made the way a real user would make it.

## Tips

- A browser session lives only while it's active; after it ends it moves to **Saved Sessions**.
- The session video is the continuous visual record — prefer it over isolated screenshots when you want the full picture of what happened.
