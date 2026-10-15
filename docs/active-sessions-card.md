<!--
group: Getting started
order: 3
-->

# Active Sessions

The **Active Sessions** card shows browser-lane sessions that are **running
right now**. When an agent drives ServiceNow through a real browser (the
"browser lane"), that live session appears here while it is open.

## What it shows

- When nothing is running, the card reads **"No active browser sessions."**
- While a session is live, it appears as a row you can watch and control:
  - A **live view** — the agent's browser is streamed frame-by-frame so you can
    see exactly what it is doing in real time.
  - A **stop control** to end the session when you want to take over or abort.

## Why it exists

The browser lane is used when a task can't be done through the API — anything
that only exists in the ServiceNow UI, or that needs a real logged-in user
session. This card is your window into that: a human can watch the agent work,
and step in through the dashboard's Browser panel if a login, CAPTCHA, or 2FA
prompt needs a person.

## Live vs. saved

- **Active Sessions** = sessions happening *now* (live stream, still open).
- **Saved Sessions** = sessions that have *finished* (recorded video +
  screenshots you can review later).

A session moves from Active to Saved when it ends.
