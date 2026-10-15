<!--
group: Instance
order: 2
-->

# Impersonator

The **Impersonator** tab holds the browser-lane login the tester agent uses to
sign in to ServiceNow **as an end user**. It is separate from the Connection
tab's API credential — one is for the API lane, this one is for driving a real
browser session.

## What it is for

Some work can only be done in the ServiceNow UI, under a logged-in session. For
that, the tester agent opens a real browser and needs an account to sign in
with. The Impersonator credential is that account.

- It needs the **impersonator** or **admin** role in ServiceNow, so the session
  can act on behalf of end users.
- It is **high privilege** — treat it like an admin login.
- It is stored **write-only**: once saved, the password is never shown back to
  you (you see a masked sentinel, and a small green dot on the tab indicates a
  credential is set).

## Walkthrough

1. Open an instance editor and switch to the **Impersonator** tab.
2. **Impersonator username** — the ServiceNow username to sign in with. This is
   stored in plain text (it is not a secret on its own).
3. **Impersonator password** — the password for that account. Stored write-only;
   on a later edit the masked value means "keep existing" unless you type a new
   one.
4. **Save** (from the form footer) to persist it.
5. **Clear impersonator credential** — removes *only* this browser-lane login,
   leaving the Connection tab's API credential untouched. Use it to rotate or
   revoke the impersonator account without disturbing API access.

## It's optional — attach mode

Leaving the Impersonator fields **blank** is a valid choice. With no stored
credential, the browser lane falls back to **attach mode**: it drives a browser
you are already logged into, instead of logging in itself. Set a credential
when you want the agent to sign in on its own; leave it blank to supply the
session yourself.
