---
inclusion: always
description: Confirmed Playwright browsersession patterns for the ServiceNow tester: login, impersonation, session lifecycle.
---

# ServiceNow Tester — Browser Lane Patterns

Learned from live UAT sessions. These patterns are for the `@servicenow:browsersession` (Playwright) browser; see `servicenow-browser-lanes.md` for when to use it instead of the Kiro panel.

## Login flow (confirmed working)

1. `@servicenow:browsersession/sn_browser_session_create()` → tell the user: "Browser session started
   (session_id: `{uuid}`). Go to the [ServiceNow app page](/app/servicenow)
   and expand the session row in the **Browser Sessions** card to watch live."
2. Navigate to `<instance_url>/login.do` — `session_expired` response is normal
   (unauthenticated redirect, not an error).
3. `@servicenow:browsersession/sn_browser_fill_tester_credential(session_id, '#user_name', '#user_password', instance_id)`
   — single call, fills both fields server-side. `instance_id` comes from
   `sn_whoami` response field `id`.
4. `@servicenow:browsersession/sn_browser_click(session_id, '#sysverb_login')`
5. Screenshot + read to verify. Confirmed login: **KC** avatar in top-right nav,
   no error banner.

## Impersonation (Next Experience shell)

URL-based navigation does NOT work — both `system_impersonate_user.do` and
`$impersonate.do` return "Page not found" in the Next Experience shell.

**Working pattern:**
1. Navigate to `/now/nav/ui/home`
2. Use `@servicenow:browsersession/sn_browser_evaluate` to shadow-DOM-click the impersonate button directly:
```javascript
(function searchAndClick(root) {
  root.querySelectorAll('*').forEach(el => {
    if (el.shadowRoot) searchAndClick(el.shadowRoot);
  });
  const btn = root.querySelector('button.impersonateUser') ||
    Array.from(root.querySelectorAll('button')).find(b => b.className.includes('impersonateUser'));
  if (btn) btn.click();
})(document);
```
3. The `<sn-impersonation>` component renders a search dialog — type the user's
   name and select.
4. Screenshot after selection to confirm persona switched.

**Do NOT** use `@servicenow:browsersession/sn_browser_click` on the avatar after the menu opens —
the `<sn-impersonation>` overlay intercepts pointer events and causes timeout.

## Session lifecycle

A browser session is **process-bound** — it lives only as long as this agent process. When the agent turn ends (or the agent exits), the Playwright browser, relay, and recording all shut down automatically. The registry entry becomes stale after that.

Consequences:
- Complete the **entire test AND call `sn_browser_session_close()`** within the same run. Never end a turn expecting the session to stay alive for the next turn.
- If running as a spawned sub-agent, the session dies when your turn returns — no matter what the Sessions card shows. Finish everything before returning.
- Never ask the user to wait while a session stays "open" across turns — it won't.

## Session close

Always call `@servicenow:browsersession/sn_browser_session_close()` at the end of the test run. The response
includes `video_path` — tell the user: "Session recording saved to `{video_path}`."

## Frame discovery

ServiceNow's Next Experience shell wraps content in iframes (e.g. `gsft_main`).
Call `@servicenow:browsersession/sn_browser_list_frames(session_id)` after first navigation to identify frame
names before using frame-scoped selectors.
