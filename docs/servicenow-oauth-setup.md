<!--
group: Getting started
order: 0
-->

# Set up OAuth in ServiceNow

The app connects with the OAuth 2.0 **client credentials** grant: it trades a
**Client ID** and **Client secret** for a token at `<instance>/oauth_token.do`.
No user password is stored. The token acts as one ServiceNow user that you
choose, so that user's roles decide what the app can read and change.

Do this once per instance. You need the `admin` role (and `security_admin`
elevation if your instance requires it for system properties).

## 1. Check the plugins

Client credentials needs the Washington DC release or later. In
**System Definition > Plugins**, make sure these are active:

- OAuth 2.0 (`com.snc.platform.security.oauth`)
- REST API Provider (`com.glide.rest`)
- Authentication Scope (`com.glide.auth.scope`)
- REST API Auth Scope (`com.glide.rest.auth.scope`)

## 2. Turn on the client credentials grant

It is off by default.

1. Open the System Properties list: type `sys_properties.list` in the filter
   navigator.
2. Search for `glide.oauth.inbound.client.credential.grant_type.enabled`.
3. If it exists, set **Value** to `true`. If not, click **New** and create it:
   - **Name:** `glide.oauth.inbound.client.credential.grant_type.enabled`
   - **Type:** `true | false`
   - **Value:** `true`
4. Save.

## 3. Create an integration user

Create a dedicated user for the app rather than using a person's account.

1. **User Administration > Users > New.**
2. Give it a clear name, for example `kirocrew.integration`.
3. Leave **Web service access only** checked if your release shows it, so the
   account cannot sign in to the UI.
4. Give it only the roles the app needs on this instance:
   - **Read-only use** (review, design, reporting): read roles for the tables
     you work with, for example `itil` or a custom read role.
   - **Development** (create and update records): the roles for the scoped app
     and tables you build in. Add `admin` only on a development instance.

The app's own per-instance permissions (create, read, update, delete) are a
second gate on top of these roles. The stricter of the two always wins.

## 4. Register the OAuth application

The menu names differ slightly between releases.

**Newer releases** (Inbound Integrations):

1. **System OAuth > Inbound Integrations > New Integration.**
2. Choose **OAuth - Client Credentials Grant**.
3. Fill in a **Name**, for example `Kiro Crew ServiceNow app`.
4. Set **OAuth Application User** to the integration user from step 3.
5. Save.

**Older releases** (Application Registry):

1. **System OAuth > Application Registry > New.**
2. Choose **Create an OAuth API endpoint for external clients**.
3. Fill in a **Name**. Leave **Client Secret** blank to have one generated.
4. If the form has no **OAuth Application User** field, add it with
   **Configure > Form Layout**, then set it to the integration user.
5. Make sure **Active** is checked, then save.

### Auth scope

If the record has an **Auth Scopes** (or OAuth scope) related list, add at least
one scope, for example `useraccount`. An empty scope list makes the token
request fail with `invalid_scope`.

## 5. Copy the Client ID and secret

Open the record again. Copy the **Client ID**, then click the lock icon next to
**Client Secret** to reveal it and copy that too. Treat the secret like a
password: do not paste it into chats, tickets or files.

## 6. Add the instance in the app

1. On the **Instances** card, click **+**.
2. Enter the **Instance URL** (`https://<name>.service-now.com`).
3. Choose **OAuth 2.0 (Client Credentials)** and paste the Client ID and secret.
4. Click **Get token**. A success message means ServiceNow issued a token.
5. Set the permissions you want, save, and activate the instance.

See **Instance > Connection** for every field on that form.

## Troubleshooting

| What you see | Likely cause | Fix |
|---|---|---|
| `401` with `access_denied` / `server_error` | The client credentials grant is off | Step 2: set the property to `true` |
| `invalid_scope` | No auth scope on the OAuth record | Add a scope such as `useraccount` |
| `invalid_client` | Wrong Client ID or secret, or the record is inactive | Re-copy both values; check **Active** |
| Token works but reads return nothing or `403` | The integration user lacks roles or ACL access | Add the needed roles to the user |
| `User Not Authenticated` | No **OAuth Application User** set | Step 4: set the integration user |
| `CERTIFICATE_VERIFY_FAILED` | The machine cannot verify HTTPS | Update the app; it ships its own certificate bundle |

The instance's **System Logs > System Log > All** usually names the exact OAuth
error.
