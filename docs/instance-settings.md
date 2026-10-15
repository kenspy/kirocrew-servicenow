<!--
group: Instance
order: 3
-->

# Settings

The **Settings** tab controls where browser-lane test artifacts are saved and
whether sensitive data is blurred in them. These settings are **per instance**.

## Session folder

The **Session folder** is the base directory where this instance's browser-lane
artifacts — videos and screenshots — are written.

1. Open an instance editor and switch to the **Settings** tab.
2. In **Session folder**, enter a path, e.g.
   `~/Documents/ServiceNow/evidence`.
3. **Save** to persist it.

How it is used:

- Videos are written to `<folder>/sessions/video/`.
- Screenshots are written to `<folder>/sessions/screenshots/`.
- **Leaving it blank** reverts to a temporary session location — artifacts
  still record, but they live in session temp rather than a folder you keep.

Set a real folder when you want saved sessions to persist somewhere you can find
and keep them; these are the files the **Saved Sessions** card plays back.

## Privacy mode

**Privacy mode** blurs sensitive fields so recordings and the live stream don't
expose private data.

1. Check **Privacy mode** on the Settings tab.
2. **Save**.

What it does:

- Blurs sensitive fields — passwords, SSN, phone, email, date of birth,
  account/card numbers — in the **live stream**, the **video recording**, and
  **screenshots**.
- The blur is applied **before first paint**, so there is no brief flash of
  unblurred values at the start of a session.
- It is **visual only**: verification still reads the true values from the page
  (the DOM is unchanged), so blurring data does not break checks that depend on
  it.

Turn it on whenever a session might display real customer or personal data that
shouldn't end up in a saved recording.
