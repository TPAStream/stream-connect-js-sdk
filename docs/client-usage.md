# Client Usage

> **Upgrading from 0.7?** See the [0.7 → 0.8 migration guide](./migration-0.7-to-0.8.md). **Upgrading from 0.8?** See the [0.8 → 0.9 migration guide](./migration-0.8-to-0.9.md).

Mount the SDK by calling `StreamConnect({...})` with your config. The minimum you need is `el` (where to mount), `employer`, `user`, and `apiToken`. Everything else has sane defaults.

![SDK default UI](https://tpastream-public.s3.amazonaws.com/sdk-docs/flow-screenshots/choose-payer.png)

## Quickstart

### Via CDN (vanilla HTML, server-rendered, Backbone, jQuery)

```html
<script src="https://app.tpastream.com/static/js/sdk-v-0.9.1.js"></script>
<div id="sdk-hook"></div>
<script>
  window.StreamConnect({
    el: '#sdk-hook',
    employer: { vendor: 'internal', systemKey: 'EMP-123' },
    user: {
      firstName: 'Joe',
      lastName: 'Sample',
      email: 'joe@example.com',
    },
    apiToken: 'YOUR-SDK-TOKEN',
  });
</script>
```

These CDN forms are supported:

* `sdk-v-0.9.1.js` (current, pinned)
* `sdk-v-0.9.0.js` (0.9.0, pinned)
* `sdk-v-0.8.8.js` (last 0.8.x, pinned)
* `sdk-v-0.8.7.js` (0.8.7, pinned)
* `sdk-v-0.8.6.js` (0.8.6, pinned)
* `sdk-v-0.8.5.js` (0.8.5, pinned)
* `sdk-v-0.8.4.js` (0.8.4, pinned)
* `sdk-v-0.8.3.js` (0.8.3, pinned)
* `sdk-v-0.8.2.js` (0.8.2, pinned)
* `sdk-v-0.8.1.js` (0.8.1, pinned)
* `sdk-v-0.8.0.js` (0.8.0, pinned)
* `sdk-v-0.7.7.js` (last 0.7.x, pinned)
* `sdk.js` (floating pointer to the latest release; updates automatically when a new version ships)

If you pin, note that you do not pick up fixes automatically. 0.8.3 fixes a bug that made Medical Mutual and SimplePay Health impossible to connect, so pinned integrations on 0.8.0–0.8.2 should move up. 0.8.6 fixes the two-factor prompt disappearing when a member resubmits their credentials while the validation is still running, so pinned integrations on 0.8.0–0.8.5 should move up to 0.8.6 or later. 0.8.7 also stops a refreshed connect access token from being dropped after the first retried request. 0.9.0 deprecates the `?accessToken=` query form (it still works) and redacts secrets from error objects; see [Migrating from 0.8 to 0.9](./migration-0.8-to-0.9.md) before you move a pinned integration up.

Pinned versions stay available indefinitely. See [Migrating from 0.7 to 0.8](./migration-0.7-to-0.8.md) for the breaking-change story before flipping the floating pointer in production.

### Via npm

```bash
npm install stream-connect-sdk
```

```js
import StreamConnect from 'stream-connect-sdk';

StreamConnect({
  el: '#sdk-hook',
  employer: { vendor: 'internal', systemKey: 'EMP-123' },
  user: { firstName: 'Joe', lastName: 'Sample', email: 'joe@example.com' },
  apiToken: 'YOUR-SDK-TOKEN',
});
```

If you only want to try the UI without wiring credentials, drop everything except `el` and add `isDemo: true`:

```js
StreamConnect({ el: '#sdk-hook', isDemo: true });
```

Demo mode renders the full UI against synthetic data; it cannot save or validate real credentials.

### In a React app

The SDK is shaped as a self-contained widget (it brings its own React internally and mounts into a DOM element you give it), so the canonical React integration is a thin `useEffect` wrapper:

```jsx
import { useEffect } from 'react';
import StreamConnect from 'stream-connect-sdk';

export function ConnectSDK({ employer, user, apiToken, ...opts }) {
  useEffect(() => {
    StreamConnect({
      el: '#sdk-hook',
      employer,
      user,
      apiToken,
      ...opts,
    });
  }, []);
  return <div id="sdk-hook" />;
}
```

Then use it like any component:

```jsx
<ConnectSDK
  employer={{ vendor: 'internal', systemKey: 'EMP-123' }}
  user={{ firstName: 'Joe', lastName: 'Sample', email: 'joe@example.com' }}
  apiToken={process.env.NEXT_PUBLIC_TPASTREAM_SDK_TOKEN}
/>
```

A few things to know about this shape:

* The SDK mounts its own React tree inside the `<div>`. Host-app React contexts, error boundaries, and refs don't compose into the SDK subtree.
* Re-calling `StreamConnect()` against the same `el` unmounts the previous root cleanly (React 19 + WeakMap-backed root cache), so toggling identity props between renders is safe.
* For SSR (Next.js / Remix), the `useEffect` runs client-side only; no special guarding needed.

A first-class React package with `peerDependencies` on `react` (no second React tree, full composition) may follow in a future release.

## Options reference

`*` in the tables below marks fields you must supply.

### Required

| Field | Description | Type | Example |
|---|---|---|---|
| `el`* | A CSS selector for where you want the SDK to render. Everything renders under this element. | String | `el: '#sdk-hook'` |
| `apiToken`* | Your SDK token. Configured ahead of time by TPAStream; not a secret (safe to ship in browser code). | String | `apiToken: 'YOUR-SDK-TOKEN'` |
| `employer.vendor`* | The `code` for the vendor your employer is configured under. Usually `internal`. | String | `employer: { vendor: 'internal' }` |
| `employer.systemKey`* | Unique systemKey for your employer on the selected vendor. | String | `employer: { systemKey: 'EMP-123' }` |
| `employer.name` | Employer display name. Only required when the employer doesn't exist yet (the SDK auto-creates it). | String | `employer: { name: 'Acme Corp' }` |
| `user`* | The user (member) connecting. Auto-created if not already in our system. Think "the employee entering their carrier credentials," not a TPAStream-staff account. | Object | see below |
| `user.firstName`* | The user's first name. | String | `user: { firstName: 'Joe' }` |
| `user.lastName`* | The user's last name. | String | `user: { lastName: 'Sample' }` |
| `user.email`* | The user's email. | String | `user: { email: 'joe@example.com' }` |
| `user.memberSystemKey` | Your system's stable ID for this user. Lets you cross-reference back from TPAStream webhooks. | String | `user: { memberSystemKey: 'mem_42' }` |
| `user.phoneNumber` | The user's phone number. | String | `user: { phoneNumber: '555-555-5555' }` |
| `user.dateOfBirth` | The user's date of birth, `YYYY-MM-DD`. | String | `user: { dateOfBirth: '1985-04-12' }` |
| `tenant` | Only needed if your token is configured to multiple tenants. TPAStream will tell you when this applies. | Object | `tenant: { vendor: 'internal', systemKey: 'tenant-key' }` |

### Theme

| Field | Description | Type | Default |
|---|---|---|---|
| `theme.primaryColor` | CSS color (hex, rgb, named) used to recolor buttons, links, focus rings, and progress bars. Scoped to the SDK subtree via `.tpa-sdk-root`; won't bleed into host-page CSS. See [Theme](./theme.md). | String | built-in indigo |

### Behavior

| Field | Description | Type | Default |
|---|---|---|---|
| `isDemo` | Renders the SDK against synthetic data. Cannot save or validate real credentials. Useful while iterating on styling. | Boolean | `false` |
| `realTimeVerification` | Show the credential-validation UI after submit. The 0.8 SDK uses an SSE stream (replaces the 0.7 polling loop) and renders validation in a non-blocking hero plus corner panel rather than blocking the carrier picker. Pass `false` to submit and advance immediately with no validation UI. | Boolean | `true` |
| `enablePatientAccessAPI` | **Default flipped to `true` in 0.8.** PAA-routed payers (carriers that authenticate via redirect to the carrier's own site rather than collecting credentials inline) take the OAuth-popup branch. With this off, they fall through to a raw credentials form that exposes an `interoperability_refresh_token` field no real user can fill. See [Interop](./interop.md). | Boolean | `true` |
| `enablePatientAccessAPISinglePage` | Same as `enablePatientAccessAPI` but performs the redirect in the current tab instead of a new window. Takes precedence over `enablePatientAccessAPI` when `true`. | Boolean | `false` |
| `forceEndStep` | Skip directly to the end widget on load. Accepts the legacy boolean form (`true` → end widget) or an explicit step number (`5` is the `FinishedEasyEnroll` step). Auto-applied when the URL contains `?forceTPAStreamSdkEnd=1` (the flag is then stripped from the address bar). | Boolean or Number | `false` |
| `includePayerBlogs` | Enable optional payer-updates blog on each enrollment form. Shows additional info about the carrier. | Boolean | `false` |
| `connectAccessToken` | Required if [Connect Access Token](./connect-access-token.md) advanced security is enabled. An `accessToken` on the page URL (fragment or query string), if present, overrides this option for that load and is stripped from the URL via `history.replaceState`; `app.tpastream.com` does not add one. See [Redirect query parameters](#redirect-query-parameters-patient-access-api). | String | unset |
| `connectAccessTokenRefreshFn` | Async function the SDK calls to mint a fresh `connectAccessToken` when the current one has expired (server returns `error_code: "expired_connect_token"`). When provided, expired-token responses trigger a transparent refresh + retry instead of bubbling up as a failed request. Without it, the SDK fires `onConnectAccessTokenExpired` and dispatches a `tpastream-connect-token-expired` window event so the host page can prompt the user. Connect tokens have a ~60-minute TTL, so long-lived pages benefit. | `() => Promise<string>` | unset |
| `renderChoosePayer` | Render the built-in choose-payer widget. If `false`, you drive payer selection from the `doneChoosePayer` callback. | Boolean | `true` |
| `renderPayerForm` | Render the built-in credentials form. If `false`, drive it from `doneCreatedForm`. | Boolean | `true` |
| `renderEndWidget` | Render the built-in end widget. If `false`, drive it from `doneEasyEnroll`. | Boolean | `true` |

### Lifecycle callbacks

| Callback | Fires when |
|---|---|
| `doneGetSDK({ user, payers, tenant, employer })` | Initial SDK bootstrap completes. First callback in the flow. |
| `doneSelectEnrollProcess()` | The select-enroll cards finish rendering (member-portal mode only; requires `connectAccessToken`). |
| `doneFixCredentials()` | The user clicked the "Fix Credentials" card in member-portal mode. |
| `doneChoosePayer({ choosePayer, usedPayers, dropdown, streamPayers })` | The choose-payer widget renders. With `renderChoosePayer: false`, this passes the props you need to drive payer selection yourself. |
| `doneCreatedForm({ formJsonSchema, returnToChoosePayer, streamPayer, streamTenant, tenantTerms, toggleTermsOfUse, validateCreds })` | The credentials form renders. With `renderPayerForm: false`, drives a fully custom form. |
| `doneTermsOfService()` | The user clicked the TPAStream Terms of Service link. |
| `donePopUp()` | The user clicked the help (?) icon on the payer info card. |
| `donePostCredentials({ params })` | The user submitted credentials and the SDK is posting them. Use it as a lifecycle signal. `params` holds the member's carrier login, so never store, log or forward it. |
| `doneRealTime()` | A credential validation started streaming progress (once per validation). Also fires with `realTimeVerification: false` when the backend starts an async validation, because the SDK still opens the progress stream then. |
| `doneEasyEnroll({ employer, payer, tenant, policyHolder, user, returnFlowFunction })` | Final callback; the enrollment is saved (possibly pending validation). |
| `handleInitErrors(error)` | An init-configuration error. Before the SDK mounts (missing `el`, insecure page), `error` is an `Error`. After it mounts (for example a rejected SDK token or embed origin), `error` is a string. Handle both: `String(error?.message ?? error)`. |
| `handleFormErrors(error, { response, request, config })` | Credential submit failed. The SDK shows the error to the user; this lets you log it. The request body's values and secret headers read `[redacted]`, so the error is safe to log. |
| `onConnectAccessTokenExpired()` | The `connectAccessToken` expired mid-session and either no `connectAccessTokenRefreshFn` was provided or the refresh attempt failed. Use to surface a "session expired, please reload" UI on the host page. Also dispatched as a `tpastream-connect-token-expired` window event for integrations that prefer a global listener. |

Each callback is documented in detail below.

### Deprecated

These still work and will continue to indefinitely; the SDK logs a one-time console warning when it sees them. Migrate at your leisure.

| Field | Use instead | Notes |
|---|---|---|
| `sdkToken` | `apiToken` | Same value. If both are set, `apiToken` wins. |
| `enableInterop` | `enablePatientAccessAPI` | Renamed in 0.8. |
| `enableInteropSinglePage` | `enablePatientAccessAPISinglePage` | Renamed in 0.8. |
| `userSchema` | (remove) | In 0.7.x this drove `react-jsonschema-form` UI-schema customization. `react-jsonschema-form` was replaced by React Hook Form + zod in 0.8, so `userSchema` no longer affects rendering. The object is forwarded into the credential-submit payload for downstream consumers. |

### Removed in 0.9.0

`fixCredentials`, `realtimeTimeout` and `maxRetries` were no-ops since 0.8.0 and are gone. Passing them does not throw: the SDK ignores unknown init options. Member-portal mode comes from the presence of `connectAccessToken`; the validation timeout is server-side. See [Migrating from 0.8 to 0.9](./migration-0.8-to-0.9.md).

### Internal / dev-only

Don't set these in production code.

| Field | What it's for |
|---|---|
| `_overrideBaseUrl` | Points the SDK at a different API host. Used by the `/sdk-test` sandbox on a staging host and integration tests. It must be an `https://` address or a path on the host page. A plain `http://` address is ignored unless its host is `localhost`, `127.0.0.1` or `[::1]`: the SDK logs a console warning and uses the production API. |
| `webViewDelegation` | Enables redirection-delegation to a top-level WebView host. The interop final redirect goes to `/patientaccessapi/sdk-interop-done-delegation/<state>/<ph>` for the host app to parse instead of `sdk_interop_done` or `window.location`. |
| `entrySdkStateId` | Overrides the SDK-generated state id to preserve SDK flow logs across a `webViewDelegation` round trip. |

## Redirect query parameters (Patient Access API)

When the Patient Access API flow returns the user from a carrier site back to the page hosting the SDK, the SDK reads these parameters automatically on init:

* **`accessToken`**: `app.tpastream.com` does not put a connect access token on the return URL. The session continues on the `connectAccessToken` your page passed at init and the rolling `X-Set-Connect-Access-Token` header. If a URL does carry one in the fragment (`#accessToken=...`, from 0.8.8), the SDK uses it in place of `connectAccessToken` and strips it. The query-string form (`?accessToken=...`) is deprecated: it still works in 0.9.0 (the SDK uses it as 0.8.8 did, strips it and logs one console warning) and will be removed in a later version. When both are present, the fragment wins. See [Migrating from 0.8 to 0.9](./migration-0.8-to-0.9.md).
* **`?forceTPAStreamSdkEnd=1`**: set by the redirect URL the SDK constructs when `enablePatientAccessAPISinglePage` is `true`. Flags the OAuth return. As of 0.8.2 the SDK surfaces a self-dismissing "Connected" toast in the floating panel and lands the member on the carrier picker so they can add another carrier — it no longer forces the full-page end widget. (With `realTimeVerification: false` there's no panel, so it falls back to the end widget.) The explicit `forceEndStep` init option below is unaffected.

Both parameters are stripped from the URL via `history.replaceState` after the SDK reads them. `replaceState` (not `pushState`) is used deliberately: the back button cannot restore the original URL, so an access token cannot leak via history navigation or browser autofill.

> **Referrer caveat:** `replaceState` runs only after the SDK script has loaded and executed. Any resources, third-party scripts, or analytics beacons fetched *earlier* in the page lifecycle can still receive the token-bearing URL in the `Referer` header. For the full referrer-protection story (host-page `<meta name="referrer">` settings, CSP `Content-Security-Policy: referrer`, and the redirect-URL hygiene we recommend), see the Pre-SDK referrer caveat in [`connect-access-token.md`](./connect-access-token.md).

You don't need to handle these parameters yourself; this section documents them so integrators who inspect the URL or rely on `popstate` events know what to expect.

## Lifecycle callbacks (in detail)

The main way an implementor interacts with the SDK is via callbacks fired at key flow points. See [SDK Flow](./sdk-flow.md) for a visual lifecycle diagram. Most callbacks pass useful data; some are pure styling hooks.

### `doneGetSDK`

First callback in the SDK flow. Fires after the initial request to TPAStream completes.

Data passed back:

* `user`
  * `email`: the same email you set in config.
  * `user_id`: TPAStream's unique identifier for this user.
  * `policy_holders`: all policy_holders already associated with the user (think "previously saved credentials per carrier"). Limited shape:
    * `payer_id`
    * `id` and `policy_holder_id`: same value, both surfaced for legacy reasons. Useful for matching webhook events back to the SDK session.
* `tenant`
  * `id` and `tenant_id`
  * `name`
  * `terms_of_use_message`: configured at the tenant level. Use if you build a custom terms widget.
* `payers`: list of `{id, payer_id, logo_url, name}`. Use when `renderChoosePayer: false`.
* `employer`
  * `id` and `employer_id`
  * `name`
  * `payers`: the preferred payers configured for this employer.
  * `show_all_payers_in_easy_enroll`: when `true`, all payers TPAStream supports render as options. Default `true` for an employer the SDK auto-creates.
  * `support_email_derived`: configured in the TPAStream app.

```js
StreamConnect({
  el: '#sdk-hook',
  // ...
  doneGetSDK: ({ user, payers, tenant, employer }) => {
    // Mirror identity into analytics, etc.
  },
});
```

### `doneSelectEnrollProcess`

Fires after `doneGetSDK` when the SDK is in member-portal mode (a `connectAccessToken` was supplied). Use for styling the two select-enroll cards.

```js
StreamConnect({
  el: '#sdk-hook',
  // ...
  doneSelectEnrollProcess: () => {
    // Style the cards
  },
});
```

### `doneFixCredentials`

Fires after the user clicks the Fix Credentials card in member-portal mode. Member-portal mode only.

```js
StreamConnect({
  el: '#sdk-hook',
  // ...
  doneFixCredentials: () => {
    // Style the fix-credentials view
  },
});
```

### `handleInitErrors`

Fires when the SDK can't initialize (missing `el`, missing required option, etc.). The argument is an `Error` when the failure happens before the SDK mounts (missing `el`, insecure page) and a plain string when it happens after mount (for example a rejected SDK token or embed origin). Handle both shapes.

```js
StreamConnect({
  el: '#sdk-hook',
  // ...
  handleInitErrors: (error) => {
    const message = typeof error === 'string' ? error : error.message;
    console.error('TPAStream SDK init failed:', message);
  },
});
```

### `doneChoosePayer`

Second callback in the SDK flow. Fires when the choose-payer widget renders.

With `renderChoosePayer: true` (default), no parameters; use this callback purely for styling.

With `renderChoosePayer: false`, the callback receives the props you need to drive your own picker:

* `choosePayer({ payer })`: call this when the user picks a payer. The payer object should come from `streamPayers`. The SDK then renders the next step.
* `usedPayers`: list of `payer_id`s that already have credentials.
* `dropdown`: `true` if the SDK intends a full-payer dropdown (same as `employer.show_all_payers_in_easy_enroll` from `doneGetSDK`).
* `streamPayers`: full list of payers for this SDK instance.

```js
StreamConnect({
  el: '#sdk-hook',
  // ...
  renderChoosePayer: false,
  doneChoosePayer: ({ choosePayer, usedPayers, dropdown, streamPayers }) => {
    const onPick = (payerId) => {
      const payer = streamPayers.find((p) => p.id === payerId);
      choosePayer({ payer });
    };
    renderMyCustomPicker({
      payers: streamPayers,
      withCredentials: usedPayers,
      onPick,
    });
  },
});
```

### `doneCreatedForm`

Third callback in the SDK flow. Fires when the credentials form renders for the chosen carrier.

With `renderPayerForm: true` (default), this is a pure styling hook (no useful parameters).

With `renderPayerForm: false`, you receive the props you need to drive a fully custom form:

* `formJsonSchema`: the JSON Schema for this carrier's credential form, including security questions and field requirements. Drive your own renderer from this shape. (In 0.7.x the SDK rendered this with `react-jsonschema-form`; that library was removed in 0.8, but the schema itself is unchanged and still emitted on this callback for custom integrations.)
* `returnToChoosePayer()`: reset to the carrier picker.
* `streamPayer`: the carrier object for this form. Its `blogs` list holds the carrier help articles shown with `includePayerBlogs`. Each article's `article_html` is the article rendered and sanitized by the server, safe to insert as HTML; `article` is the raw Markdown, which you should show only as text.
* `streamTenant`: the tenant object. Useful for adjusting copy.
* `tenantTerms`: custom terms-of-service configured by the tenant.
* `toggleTermsOfUse()`: opens the Terms of Use overlay.
* `validateCreds({ params })`: submit the form. Triggers the realtime-validation path.

```js
StreamConnect({
  el: '#sdk-hook',
  // ...
  renderPayerForm: false,
  doneCreatedForm: ({
    formJsonSchema,
    returnToChoosePayer,
    streamPayer,
    streamTenant,
    tenantTerms,
    toggleTermsOfUse,
    validateCreds,
  }) => {
    // Render your form from formJsonSchema; on submit call validateCreds({ params }).
  },
});
```

### `doneTermsOfService`

Fires when the user clicks the TPAStream Terms of Service link. Pure styling hook.

```js
StreamConnect({
  el: '#sdk-hook',
  // ...
  doneTermsOfService: () => {},
});
```

### `donePopUp`

Fires when the user clicks the help (?) icon on the payer info card to open the carrier-specific help drawer. Pure styling hook.

```js
StreamConnect({
  el: '#sdk-hook',
  // ...
  donePopUp: () => {},
});
```

### `donePostCredentials`

Fires when the user submits the credentials form and the SDK is posting them, before the SDK advances to validation. Use it as a lifecycle signal: show your own progress state, or record that the member reached this step.

`params` holds the member's carrier username, password and security answers. The SDK sends them to TPAStream itself; your page does not need them. Do not store, log or send them to your own backend or to an analytics or error-reporting service. If you need a record of the submit, record that it happened and which carrier (`payer_id`), not the payload.

Common payload fields (vary by carrier):

* `params`
  * `username`
  * `password`
  * `date_of_birth`
  * `termsAndServices` and `accept`: user accepted the TPAStream terms of use.
  * `payer_id`
  * `tenants_accept`: list of booleans, one per tenant the user accepted terms for.
  * `tenantAcknowledgement`: user acknowledged the carrier-data-sharing notice.
  * `security_question_first` / `security_question_first_choice`
  * `security_question_second` / `security_question_second_choice`
  * `security_question_third` / `security_question_third_choice`

In 0.8 the credential-submit response also includes a `task_token` (a short-lived task-scoped JWT bound to the validation task) that the SDK uses internally to subscribe to the `/v3/sdk/progress/<task_id>/stream` SSE channel. You don't need to handle the token; the SDK uses it transparently. The token is audience-locked to `sdk:sse:progress`, valid for 10 minutes, and tied to the submitting user.

```js
StreamConnect({
  el: '#sdk-hook',
  // ...
  donePostCredentials: ({ params }) => {
    // Record the step, never the credentials.
    trackEvent('carrier_credentials_submitted', { payerId: params.payer_id });
  },
});
```

### `handleFormErrors`

Fires when the credential submit fails. The SDK already shows the error to the user; this callback lets you log or instrument it.

The SDK removes secrets before it calls you. Every value below is safe to log or send to an error reporter, and `JSON.stringify(error)` is safe too.

* `error`: the HTTP error. `error.message` (for example `Request failed with status code 422`), `error.code`, `error.status`, and `error.config`, `error.request` and `error.response`, which are the same objects as below.
* `error_parts`
  * `response`: `{ status, statusText, data, headers, config }` from the server. `data.message` is the text the SDK showed the member. Undefined when the request never reached the server.
  * `request`: `{ method, url }`.
  * `config`: `{ method, url, baseURL, params, headers, data }`. `data` (the submitted form: carrier username, password, security answers) is a JSON string with the same field names and every value `[redacted]`, so `JSON.parse(config.data)` still works; a body that is not a JSON object is the string `[redacted]`. Every secret header reads `[redacted]` too: `X-TPAStream-Token`, `X-Connect-Access-Token`, `X-Tenant-Key`, and any header whose name contains `auth`, `cookie`, `token`, `secret`, `passw`, `key`, `session`, `credential` or `signature`. Other headers, such as `X-SDK-Version` and `X-Tenant-Label`, keep their values.

`handleFormErrors` also fires with just the error (no second argument) when the policy-holder refresh after a successful submit fails.

```js
StreamConnect({
  el: '#sdk-hook',
  // ...
  handleFormErrors: (error, parts) => {
    const status = parts?.response?.status;
    const message = parts?.response?.data?.message || error.message;
    sendToYourLogger('Credential submit failed', { status, message });
  },
});
```

### `doneRealTime`

Fires once per credential validation, when its progress stream starts. It also fires with `realTimeVerification: false` whenever the backend starts an async validation, because the SDK still opens the progress stream then (so a two-factor prompt can appear). Pure styling hook.

```js
StreamConnect({
  el: '#sdk-hook',
  // ...
  doneRealTime: () => {},
});
```

### `doneEasyEnroll`

Final callback. Fires when enrollment is saved (possibly still pending validation).

Properties:

* `employer`
* `payer`
* `tenant`
* `user`
* `pending`: `true` if the policyHolder is still pending validation.
* `endingMessage`: backend-provided message tailored to the credential status.
* `policyHolder`: the saved policy_holder.
  * `policy_holder_id`
  * `payer_id`
  * `login_correction_message`: only populated when `login_problem` is something other than `'valid'` or `null`.
  * `login_needs_correction`: `true` if credentials were flagged invalid by realtime validation.
  * `login_problem`: one of:
    * `'valid'`: credentials are fine. Claims should start collecting shortly.
    * `'invalid'`: the crawl engine confirmed bad credentials. The user will be prompted to re-enter them.
    * `'locked'`: the carrier has locked this account. Requires user action on the carrier's site to resolve.
    * `'broken'`: the crawl engine identified an issue requiring carrier-side fixes to make progress.
    * `'needs_two_factor'`: the carrier requires 2FA on this login. The 0.8 SDK handles 2FA inline in the validation hero (method picker, code entry); customers who burn through 2FA prompts and reach a terminal failure end up here.
    * `'incomplete'`: the user's carrier-site registration is incomplete. Requires user action to resolve.
    * `'inactive'`: the account is inactive on the carrier site.
    * `'sec_question'`: security-question answers were wrong. The user will be prompted to re-enter them.
    * `'wrong_secondary'`: the account is configured with an unsupported secondary authentication method. The user will be prompted to switch the account to security questions.
    * `null`: still being confirmed. Can take up to 24 hours depending on carrier-site uptime.

With `renderEndWidget: true` (default) you also get:

* `returnFlowFunction()`: restart the SDK or return to the payer form, depending on whether credentials were valid.

```js
StreamConnect({
  el: '#sdk-hook',
  // ...
  doneEasyEnroll: ({
    employer,
    payer,
    tenant,
    policyHolder,
    user,
    returnFlowFunction,
  }) => {
    if (policyHolder.login_problem === 'valid') {
      analytics.track('enrollment_succeeded', { payer: payer.name });
    }
  },
});
```
