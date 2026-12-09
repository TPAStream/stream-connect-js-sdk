!['Tpastream Logo'](https://s3.amazonaws.com/tpastream-public/tpastream-logo-hori-RGB.179x33.png)

# Stream Connect JavaScript SDK

## Version

### 0.9.1

A page that still passes the connect access token in the deprecated `?accessToken=` query string now sends `X-SDK-Version` with a `+query-token` suffix (for example `0.9.1+query-token`), so TPA Stream can count those pages. The marker carries no token and no personal data; pages on the fragment form are unchanged.

### 0.9.0

Security and packaging release with a few breaking removals. A page written for 0.8.8 keeps working without a code change. The `?accessToken=` query form of the connect access token is deprecated: it still works in 0.9.0, as in 0.8.8, logs one console warning, and will be removed in a later version; use the URL fragment (`#accessToken=...`). The init options `realtimeTimeout`, `maxRetries` and `fixCredentials` and the React Native hook are removed. Errors passed to callbacks carry a redacted request config, so a failed credential submit no longer exposes the member's password or your tokens. Carrier help articles and the Terms of Use are shown from HTML the TPA Stream server sanitizes, so the SDK no longer bundles DOMPurify or a Markdown renderer. The package has zero runtime dependencies, ships TypeScript types, and `sdk.js` is about 100 KB smaller. Headless `doneStep3`, `doneStep4` and `doneEasyEnroll` now fire once per step. Read the [0.8 to 0.9 migration guide](docs/migration-0.8-to-0.9.md).

### 0.8.8

The credential submit (add or fix a carrier) now sends the member's email as `user_email` instead of the whole user object, so the request no longer grows with each carrier the member has. No API change: the server already reads `user_email`.

The SDK also reads a connect access token from the URL fragment (`#accessToken=...`) and strips it from the address bar. A fragment never reaches the host's web server, so the token stays out of its access logs. The query-string form still works.

### 0.8.7

Dependency release: axios is removed. The SDK now sends its requests with the browser's built-in `fetch`, which takes about 26 packages out of the SDK's runtime dependency tree. The requests, headers and query strings on the wire are unchanged. Errors passed to `handleFormErrors` and `doneGetSDK` keep `response.status`, `response.data`, `message`, `code` and `config`; see the [CHANGELOG](./CHANGELOG.md) for the few fields that changed. Fix: after a connect token refresh, later requests now carry the new token instead of the original one.

### 0.8.6

Security release: axios is upgraded to 1.20.0 and DOMPurify to 3.4.17, and the zod dependency is removed, clearing every `npm audit --omit=dev` advisory against the SDK's runtime dependencies. No API or wire-format change. The `X-SDK-Page-Path` header is now read on each request instead of once at mount. The carrier credential form no longer invites the browser to fill in the login saved for the host site. Fix: a member who resubmits the same credentials while that validation is still running keeps the 2FA method picker or code prompt instead of sticking on "Connecting…" until a reload.

### 0.8.5

The entry screen's "Manage your carriers" tile now carries an "X logins need attention" pill (red if any critical problem exists, amber otherwise, hidden at zero), so members in portal mode see broken logins without clicking in. The SDK also reports the hosting page's pathname (`X-SDK-Page-Path`) so fix-credentials emails can route members of SDK-only tenants back to the portal page that embeds the widget.

### 0.8.4

Credential validations that outlive a single progress stream now keep reporting live. A stream connection is capped at about ten minutes server-side; the SDK reattaches to the running validation instead of showing "Still working on it" and going quiet, so members on slow carriers or long MFA waits see the flow finish rather than having to reload.

### 0.8.3

Fix: carriers whose credential form asks for a Date of Birth (Medical Mutual, SimplePay Health) could not be connected at all. The value was discarded before submit, so the server rejected the enrollment as missing a required field and no input format worked. Regression introduced in 0.8.0. Date fields now render as a native date input.

### 0.8.2

Patient Access API (OAuth) connections finish with a self-dismissing "Connected" toast and return the member to the carrier picker instead of dead-ending on a full-page end widget. Tapping an already-connected carrier opens a status view first. Fix: 2FA-required carriers reach the verification-method picker rather than a false "Connected". `StreamConnect()` refuses to mount on insecure (plain-HTTP) host pages.

### 0.8.1

Handle expired `connectAccessToken` cleanly. Long-lived pages no longer surface the misleading 422 when the ~60-minute server-side TTL elapses; integrations opt into transparent refresh via a new server-side endpoint hook, or a clean expiry callback as a fallback. See the [Refreshing an expired token](./docs/connect-access-token.md#refreshing-an-expired-token-081) integration guide.

### 0.8.0

Polished default appearance, React 19 + TypeScript, real-time credential-validation streaming, and a substantial dependency cleanup. The init() contract is backward-compatible: every option supported in 0.7.7 keeps working, including the custom render props (`renderChoosePayer`, `renderPayerForm`, `renderEndWidget`).

## Philosophy

This SDK embeds the [EasyEnrollment platform](https://www.easyenrollment.net) into the host application's own pages. From 0.8.0 onward, the SDK ships with a polished default appearance so it looks good out of the box on any host page, with no required CSS work. Branding is configurable via `theme.primaryColor`, and the existing custom render props remain available for integrators who want full control over a particular step.

## Change Log

Latest highlights below. The full per-version changelog lives in
[CHANGELOG.md](./CHANGELOG.md).

### 0.9.0 highlights

Deprecated (still works in 0.9.0; will be removed in a later version):

* The `?accessToken=` query form of the connect access token. It is
  used as in 0.8.8, stripped from the address bar, and reported with
  one console warning. Use the URL fragment (`#accessToken=...`); when
  both are present, the fragment wins.

Breaking changes (see the [migration guide](./docs/migration-0.8-to-0.9.md)):

* The init options `realtimeTimeout`, `maxRetries` and `fixCredentials`
  are removed. They did nothing. Passing them does not throw.
* The React Native hook (`stream-connect-sdk-hook`) is removed. Embed
  the web SDK in a WebView.
* Errors passed to `handleFormErrors` and `doneGetSDK` carry a redacted
  request config: body values and secret headers read `[redacted]`.
  A JSON body keeps its field names, so `JSON.parse(config.data)` still
  works.
* `_overrideBaseUrl` accepts only `https://` (plain `http://` only for
  `localhost`).
* Carrier help articles and the Terms of Use are rendered from HTML the
  TPA Stream server sanitizes (`article_html`, `sanitized_html`), with a
  plain-text fallback. Integrators need do nothing. The SDK no longer
  bundles DOMPurify or a Markdown renderer.

Security:

* Credentials and tokens are redacted from errors and console output.
* No client-side HTML sanitizer dependency is left to patch.
* The widget keeps no copy of typed credentials outside the form.

Fixes:

* Headless `doneStep3` and `doneStep4` fire once per step entry, and
  `doneEasyEnroll` fires exactly once per enrollment.
* The popup check for redirect carriers stops after two hours, on
  unmount, or when the member tries again. A popup that reads as closed
  gives the button back without stopping the check.

Packaging:

* Zero runtime dependencies (react-hook-form, DOMPurify, marked, axios
  and zod are gone), TypeScript types, the MIT licence and third-party
  notices are included.
* `sdk.js` is 496,689 bytes, down from 595,569 in 0.8.8.
  `sdk-headless.js` is 469,198 bytes, down from 568,078.
* Releases are intended to be published from continuous integration
  with provenance.

### 0.8.8 highlights

* The credential submit (`POST` and `PUT policy_holder_sdk/policy_holder`)
  sends `user_email` in place of the `user` object. The body no longer
  carries every policy holder on the member, so it stays at a few
  hundred bytes.
* No `init()` or callback change. The server already reads
  `user_email`, and the two-factor calls already send it.
* A connect access token in the URL fragment (`#accessToken=...`) is
  read and stripped, like the `?accessToken=...` query form. When both
  are present, the fragment wins.

### 0.8.7 highlights

* axios is removed. The SDK's HTTP client is now a small wrapper
  around the browser's `fetch`, and the runtime dependency tree
  shrinks from 57 packages to 30. `npm audit --omit=dev` still
  reports no advisories.
* The requests the SDK sends are unchanged: same URLs, query strings,
  headers and JSON bodies, no timeout, and cookies only on same-origin
  requests, as before.
* Errors handed to `handleFormErrors` and `doneGetSDK` keep the fields
  integrators read (`response.status`, `response.data`,
  `response.headers`, `message`, `code`, `config`, `request`). The
  error's `name` is now `SdkHttpError` instead of `AxiosError`, and
  `request` is a small `{ method, url }` object instead of an
  `XMLHttpRequest`. The full list is in the CHANGELOG.
* Fix: after `connectAccessTokenRefreshFn` returns a new connect
  token, every later request now uses it. Before, when a
  `connectAccessToken` was passed to `init()`, only the retried
  request carried the new token, and later requests went out with the
  original one.
* A slow request that comes back expired after another request's
  refresh has finished is retried with the new token, instead of
  calling `connectAccessTokenRefreshFn` a second time.

### 0.8.6 highlights

* Fix: a member who submits the same credentials again while that
  validation is still running keeps the 2FA method picker or code
  prompt. Before, the widget stuck on "Connecting…" until the page was
  reloaded.
* Dependency security upgrades: axios 1.20.0 and DOMPurify 3.4.17.
  zod is removed; the carrier credential form is now checked by a
  small built-in validator with the same rules and messages.
  `npm audit --omit=dev` reports no advisories against the SDK's
  runtime dependencies.
* `X-SDK-Page-Path` is read as each request is sent, not once at
  mount, so a single-page host that changes route reports the page
  the widget is actually on.
* The validation hero no longer sits flush against the step below it
  when a member returns to the carrier picker or the fix-credentials
  screen after a validation.
* New docs for the per-key embed origin allowlist: the
  `origin_not_allowed` error and an FAQ entry. TPA Stream support
  turns the allowlist on.
* The carrier username and password fields opt out of autofill.
  Because the SDK runs inside the host's page, the browser used to
  offer the login saved for the host site, and a customer reported a
  member's host-site login being filled into the carrier form.

### 0.8.5 highlights

* "X logins need attention" pill on the entry screen's Manage tile:
  combined critical + warning count from the same severity
  classification the carrier list uses, red when any critical problem
  exists, amber otherwise, absent at zero. Updates live as
  validations complete, with no extra requests.
* The widget reports the page it is mounted on via `X-SDK-Page-Path`,
  letting the backend stamp the embed location per SDK token and
  tenant and route fix-credentials emails back to the hosting portal
  page. Older backends ignore the header.

### 0.8.4 highlights

* A validation that outlives one progress-stream connection keeps
  streaming. The server caps a single SSE connection at roughly ten
  minutes, but the validation behind it can run far longer: the
  post-MFA claims pull is usually what takes the time. The SDK now
  re-fetches the policy holder for a fresh stream token and
  resubscribes, up to ten times, covering the validation's whole
  observable lifetime.
* Members who used to dead-end on "Still working on it" until they
  reloaded the page now watch the connection complete. `pending_async`
  is still there, but only for when reattach genuinely can't proceed.
* Dropped connections take the same path behind a backoff, so an SSE
  blip no longer ends a validation's live reporting.
* Requires the policy-holder GET to serve `task_id` + `task_token`
  (stream #15091). Against an older backend the SDK falls back to the
  previous `pending_async` behavior rather than failing.

### 0.8.3 highlights

* Fix: a carrier whose credential form includes a **Date of Birth**
  field — Medical Mutual, SimplePay Health — could not be connected.
  Whatever the member typed was dropped before the request left the
  browser, so the server rejected the enrollment as missing a required
  field and returned a validation error no input format could clear.
  Introduced in 0.8.0 by a spread-order change; ten weeks in the field.
* Date fields (`{"type": "string", "format": "date"}` in the carrier
  schema) now render as a native date input rather than a bare text
  box, so the submitted value is always the ISO `YYYY-MM-DD` the
  backend expects.
* The React Native hook (`stream-connect-sdk-hook`) was never affected.

### 0.8.2 highlights

* Patient Access API (OAuth) connections end with a self-dismissing
  "Connected" toast in the floating panel and return the member to the
  carrier picker, instead of dead-ending on a full-page end widget.
* Tapping an already-connected carrier opens a status view (status,
  last-synced, masked username, claim-sync summary) with credentials
  gated behind an explicit "Update sign-in info" / "Reconnect".
* Fix: 2FA-required carriers reach the verification-method picker
  rather than a false "Connected" — the realtime flow keys off a live
  validation task rather than `realTimeVerification`.
* `StreamConnect()` refuses to mount on insecure (plain-HTTP) host
  pages; `localhost` / `127.0.0.1` / `[::1]` still work for local dev.

### 0.8.1 highlights

* Handle expired `connectAccessToken` (the ~60-minute server-side
  TTL) without the misleading 422. Opt in to transparent recovery by
  wiring `connectAccessTokenRefreshFn` against a server-side refresh
  endpoint (Flask + Express snippets in [docs](./docs/connect-access-token.md#refreshing-an-expired-token-081)),
  or use the `onConnectAccessTokenExpired` callback (and
  `tpastream-connect-token-expired` window event) to render a
  "session expired" UI as a fallback. Parallel-request stampede
  guarded; notifications coalesced to one per expiry cycle.
  Integrations that wire nothing see a cleaner error message but
  still need a page reload to recover.

### 0.8.0 highlights

* Polished default appearance; no host-page CSS required.
* `theme.primaryColor` init option recolors buttons, links, focus
  rings, and progress bars.
* React 19, full TypeScript port; substantial dependency cleanup
  (Bootstrap, jQuery, FontAwesome, react-jsonschema-form, react-popup,
  react-select, query-string and others removed).
* Non-blocking credential validation: SSE-driven progress in a hero
  element + corner panel, parallel validations, inline 2FA, no
  modal/full-screen takeover.
* `enableInterop` -> `enablePatientAccessAPI` rename (legacy alias
  kept indefinitely).
* `realtimeTimeout` and `maxRetries` accepted but `@deprecated`
  no-ops (knobs for the deleted polling loop).
* `fixCredentials` accepted but `@deprecated` and ignored;
  member-portal mode is derived from `connectAccessToken` presence.
* Backward-compatible with 0.7.7 at the `init()` call site. See
  [`docs/migration-0.7-to-0.8.md`](./docs/migration-0.7-to-0.8.md)
  for the upgrade story.

## Example Page

[Here!](https://www.tpastream.com/sdk_demo.html)

## Package

[Here!](https://www.npmjs.com/package/stream-connect-sdk)

## Additional Documentation

Start with [`docs/`](./docs/README.md) for a full table of contents.
Common entry points:

* [Quickstart](docs/quickstart.md)
* [Client Usage](docs/client-usage.md): full init option reference
* [Migrating from 0.7.x to 0.8](docs/migration-0.7-to-0.8.md)
* [Migrating from 0.8.x to 0.9](docs/migration-0.8-to-0.9.md)
* [SDK Flow](docs/sdk-flow.md)
* [Two-Factor Authentication](docs/two-factor.md)
* [Fix Credentials](docs/fix-credentials.md)
* [Patient Access API (Interop)](docs/interop.md)
* [Theme](docs/theme.md)
* [Connect Access Token](docs/connect-access-token.md)
* [Errors](docs/error.md)
* [FAQ](docs/faq.md)

The separate React Native hook package (`stream-connect-sdk-hook@0.6.2`)
was **removed** from this repository in 0.9.0. Embed the main SDK in a
WebView instead; the published 0.6.2 tarball on npm still installs but
receives no updates.
[Quickstart > Mobile](docs/quickstart.md#mobile-android-ios-react-native)
has end-to-end examples.

## Development Commands

```
npm ci                     # install dependencies
npm run build              # build sdk.js, sdk-headless.js and types/
npm run format             # biome check --write across assets/
npm test                   # lint + typecheck + unit tests (runs all three below)
npm run test:lint          # biome check assets/
npm run test:types         # tsc --noEmit
npm run test:unit          # node --test over assets/**/*.test.ts
```

Bump the `version` in `package.json` with each release (the bundles read
it at build time) and update [CHANGELOG.md](./CHANGELOG.md).

## Local sandbox

A dev-only `/sdk-test` route is wired into the stream webapp for
iterating on the SDK against a real backend. It mints a fresh
connect access token server-side per request and embeds the SDK with
a known-good fixture. See `stream/views.py::sdk_test` in the
[stream repo](https://github.com/LakeEriePartners/stream) for the
implementation, and `stream/static/js/sdk-test.js` for the bundled
SDK artifact it serves.
