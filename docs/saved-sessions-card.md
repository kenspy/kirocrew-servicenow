<!--
group: Getting started
order: 4
-->

# Saved Sessions

The **Saved Sessions** card is the archive of **finished** browser-lane
sessions. When a live session ends, its recording is saved and listed here so
you can review what the agent did after the fact.

## What it shows

Each saved session is a row with:

- The **session id** (a short identifier).
- The **agent** that ran it (e.g. `servicenow-tester`).
- The **instance** it ran against.
- The **date/time** it ran and its **duration**.
- Two artifact actions on the right:
  - **Video** — play back the full session recording. The browser lane records
    a continuous video of everything the agent did, so you get the complete
    visual trail without reading a transcript.
  - **Screenshots** — open the still images captured during the session, used
    as evidence for specific moments or checks.

The count badge next to the title shows how many saved sessions there are.

## Purpose

Saved Sessions give you an auditable, re-watchable record of browser-lane work:

- **Evidence** — confirm an agent actually performed a UI step, with video and
  screenshots as proof.
- **Review** — watch back what happened when a task behaved unexpectedly.
- **History** — a durable list of past sessions per instance.

## Where the files live

Video and screenshots are written to the **Session folder** configured per
instance (see **Instance → Settings**). If no folder is set, they go to a
temporary session location. Videos are organized under
`<folder>/sessions/video/` and screenshots under
`<folder>/sessions/screenshots/`.
