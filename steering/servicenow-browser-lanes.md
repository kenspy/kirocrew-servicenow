---
inclusion: always
description: Which browser a ServiceNow agent uses: the Kiro Browser panel or the Playwright browsersession, with login, evidence and impersonation rules.
---

# ServiceNow — choosing a browser

There are two browsers. They are separate programs with separate logins: signing in to one never signs you in to the other.

| Use the Kiro panel (`@kirocrew-core/browser`) when | Use `@servicenow:browsersession/sn_browser_*` (Playwright) when |
|---|---|
| The user is in the chat and can watch | Nobody is watching (cron, unattended run) |
| The user signs in through the credentials sheet | A stored app credential must be filled (`sn_browser_fill_credential`, `sn_browser_fill_tester_credential`) |
| The developer and tester share one login in the dev-test loop | A saved `.webm` video is needed (Saved Sessions card) |
| The page gives readable refs in `snapshot` | The panel snapshot is blank or a control has no ref (for example a shadow-DOM-only button) |
| Kiro's Replay on the chat card is enough as the recording | Privacy mode must blur personal data in the recording |

Default: the Kiro panel, when the user is in the chat.

## Rules

1. **Choose once.** Pick a browser at the start of the task and stay with it. Switch only when the chosen one is blocked, and say why.
2. **Logins never carry over.** After a switch, sign in again in the new browser. Never assume a login.
3. **Say which one you used.** The first line of every hand-off and test report is `Browser: panel` or `Browser: browsersession`.
4. **Evidence follows the browser.**
   - Panel: Kiro's Replay on the chat's browser card is the recording. `screenshot` writes a PNG and returns its path; list the paths. A page that embeds a frame from another site refuses screenshots; use `read` text as evidence there.
   - browsersession: screenshots plus the video path that `sn_browser_session_close` returns.
5. **Passwords.** In the panel you never type a password, and the app's stored credentials (tester, impersonator) cannot be used there. Use `ask` with kind `credentials` so the user signs in. Stored credentials exist only in browsersession.
6. **Impersonation in the panel.** After the user signs in as an account allowed to impersonate, use ServiceNow's own menu: user avatar > Impersonate user > search > select. If the control has no ref, switch to browsersession and use the shadow-DOM pattern in `servicenow-tester-browser.md`. End impersonation before you hand back.
7. **Reading the page.** Panel: prefer `read` and `snapshot`; the `js` op asks the user for approval unless they trust the site. browsersession: `sn_browser_get_text`, `sn_browser_evaluate`, `sn_browser_current_url`.
8. **Lifetime.** The panel belongs to the chat session: finish the browser work in the same turn. A browsersession session dies with the agent's process: close it with `sn_browser_session_close` in the same run.
