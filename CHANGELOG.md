# Changelog

All notable changes to the `stream-connect-sdk` npm package. The
React Native hook (`stream-connect-sdk-hook`) was removed from this
repository in 0.9.0; see
[Migrating from 0.8 to 0.9](./docs/migration-0.8-to-0.9.md).

## 0.9.1

A page that passes the connect access token in the deprecated
`?accessToken=...` query string now says so in the SDK's version header,
so TPA Stream can see which integrations still need to move to the
fragment form (`#accessToken=...`) before the query form is removed.
Nothing changes for your page.

* **What is sent.** On a page load where the SDK took the token from the
  query string, the existing `X-SDK-Version` header carries a suffix:
  `0.9.1+query-token` instead of `0.9.1`. It is the same header on the
  same requests. There is no new header and no new request.
* **What is not sent.** The marker is a fixed word. It carries no token
  and no personal data. A page that uses the fragment form, the
  `connectAccessToken` init option or no token sends the plain version,
  and so does a page whose URL has a token in both the fragment and the
  query string, because the fragment is the one the SDK uses.
* **Who is affected.** Only pages that still use the deprecated query
  form. To stop sending the marker, put the token after a `#`. See
  [Migrating from 0.8 to 0.9](./docs/migration-0.8-to-0.9.md).

## 0.9.0

Read the [0.8 to 0.9 migration guide](./docs/migration-0.8-to-0.9.md)
before you upgrade. A page written for 0.8.8 keeps working on 0.9.0
without a code change. If your page never put a token in its URL's
query string, never passed the three removed options, never used the
React Native hook and never read the submitted values from an error
object, nothing changes for you.

### Deprecated

These still work in 0.9.0 and will be removed in a later version.

* **The `?accessToken=...` query-string form of the connect access
  token.** A page that loads with `?accessToken=...` in its query
  string still uses that token, exactly as 0.8.8 did: it takes
  precedence over the `connectAccessToken` init option, and the SDK
  removes it from the address bar with `history.replaceState`, keeping
  the other query parameters and the fragment. The SDK now also logs
  one console warning. Put the token after a `#` instead:
  `https://your-site.example/enroll#accessToken=...`. A query string
  reaches your web server's logs and `Referer` headers; a fragment
  does not. The fragment form has worked since 0.8.8, and when both
  are present the fragment wins.

### Breaking changes

* **The init options `realtimeTimeout`, `maxRetries` and
  `fixCredentials` are removed.** They have done nothing since 0.8.0.
  An old init object that still passes them keeps working, because the
  SDK ignores unknown options, but TypeScript will flag them. `isDemo`,
  `enableInterop` and `enableInteropSinglePage` stay.
* **The React Native hook is removed** (`stream-connect-sdk-hook`, the
  `sdk-hook/` package). It could not be built. Embed the web SDK in a
  WebView and forward callbacks with `postMessage`; see
  [Quickstart > Mobile](./docs/quickstart.md#mobile-android-ios-react-native).
  The published 0.6.2 package still installs but gets no updates.
* **Error objects carry a redacted request config.** The error passed
  to `handleFormErrors` (and its second argument), and the error passed
  to `doneGetSDK` when the first request fails, no longer expose the
  request body's values or secret headers. `config.data` is still a
  JSON string with the same field names, but every value reads
  `[redacted]` (a body that is not a JSON object is the string
  `[redacted]`), so `JSON.parse(config.data)` keeps working and a
  failed credential submit no longer hands your code the member's
  username, password or security answers. The headers
  `X-TPAStream-Token`, `X-Connect-Access-Token`, `X-Tenant-Key` and
  `X-Set-Connect-Access-Token`, and any header or query parameter whose
  name contains `auth`, `cookie`, `token`, `secret`, `passw`, `key`,
  `session`, `credential` or `signature`, read `[redacted]` too. The
  status, URL, non-secret headers and `response.data` keep their
  values. If your code reads `config.data` from an error, switch to
  `response.status` and `response.data.message`.
* **`_overrideBaseUrl` accepts only `https://` addresses and paths on
  the host page.** Plain `http://` is accepted only for `localhost`,
  `127.0.0.1` and `[::1]`. Any other value is ignored with a console
  warning and the SDK uses the production API. It is an internal option
  for sandboxes and tests, so most integrations are unaffected.
* **Carrier help articles and the Terms of Use are rendered from HTML
  that the TPA Stream server sanitizes.** The server sends the article
  as `article_html` and the terms as `sanitized_html`. When the field
  is missing or empty, the widget shows the plain `article` or `text`
  as text with line breaks kept. The SDK never inserts `html_string`
  and no longer renders Markdown. This version needs nothing from
  integrators, and nothing the SDK passes to your callbacks changes.
  If you show these texts in your own UI, use `article_html` and
  `sanitized_html`, not `article` as Markdown or `html_string`.

### Security

* Credentials and tokens are redacted from errors and console output.
  See "Error objects carry a redacted request config" above. A failed
  request now logs only its message and status to the console, never
  the error object. Because the redacted error is safe to log,
  `JSON.stringify(error)` and error reporters such as Sentry no longer
  capture a member's password or your API tokens.
* The SDK no longer bundles a client-side HTML sanitizer or a Markdown
  renderer (DOMPurify and marked), so an advisory against either
  library no longer forces an SDK security release.
* The carrier credentials form keeps no copy of typed credentials
  outside its own state. Before, a member who typed a username and
  password, opened "View Terms of Use", went back and chose another
  carrier saw the first carrier's username and password filled in on
  the second carrier's form. Values typed before opening the terms are
  still there after closing them. Going back, or choosing any carrier
  again, shows an empty form.

### Fixes

* `doneStep3`, `doneStep4` and `doneEasyEnroll` no longer fire on every
  re-render when you set `renderChoosePayer`, `renderPayerForm` or
  `renderEndWidget` to `false`. `doneStep3` and `doneStep4` fire once
  each time the member enters the step (`doneStep4` once per chosen
  carrier), and `doneEasyEnroll` fires exactly once per completed
  enrollment. Your own picker, form or end screen is no longer
  remounted while a live validation updates. `doneStep3` fires again
  while the member stays on the picker only when the data it hands you
  changes, for example when a validation finishes and the carrier joins
  `usedPayers`. Arguments are unchanged. Before, `doneEasyEnroll` also
  fired twice for a Patient Access API popup carrier with
  `realTimeVerification: false`.
* The status check for a Patient Access API carrier that opens in a
  popup now stops after two hours (as long as the server keeps an
  unfinished connection), when the widget unmounts, and before a second
  submit starts a new check. Before, the button stayed on "connecting"
  and a second submit started a second check. When the popup reads as
  closed, the button works again and a short warning asks the member
  to try again if they closed the window early, but the check keeps
  running: a carrier sign-in page that sends a
  `Cross-Origin-Opener-Policy` header makes an open popup read as
  closed, and a member who finishes signing in is still connected.
  When the check gives up after two hours, a short warning says the
  carrier did not answer in time.

### Packaging

* The package has zero runtime dependencies. It never installed
  anything for consumers beyond its pre-built bundles, and now
  `package.json` says so. react-hook-form, DOMPurify, marked, axios and
  zod are all gone from the bundles; React and a few UI libraries are
  the only third-party code left inside them.
* TypeScript types ship with the package (`types/public-api.d.ts`,
  wired through `types` and `exports`, for the main entry and
  `stream-connect-sdk/headless`).
* The package declares the MIT licence, includes the `LICENSE` file,
  and ships the third-party notices (`sdk.js.LICENSE.txt` and
  `sdk-headless.js.LICENSE.txt`).
* The bundles are smaller. `sdk.js` is 496,689 bytes (about 143 KB
  gzipped), down from 595,569 bytes in 0.8.8 (about 178 KB gzipped).
  `sdk-headless.js` is 469,198 bytes (about 136 KB gzipped), down from
  568,078 bytes (about 171 KB gzipped).
* The runtime version string comes from `package.json`, so the bundle
  header, the console line and the `X-SDK-Version` header always match
  the package version.
* CI builds both bundles and loads them in headless Chromium before a
  change can merge. Releases are intended to be published from
  continuous integration with npm trusted publishing and provenance; the
  first such release has not happened yet.

## 0.8.8

### A connect access token in the URL fragment

The SDK now also reads `accessToken` from the URL fragment
(`#accessToken=...`) and strips it with `history.replaceState`,
keeping the rest of the fragment, hash routes included. A fragment is
never sent to the host's web server, so it stays out of access logs.
The query-string form (`?accessToken=...`) still works and is still
stripped; when both are present the fragment wins.

The docs no longer say that `app.tpastream.com` adds `?accessToken=`
to the Patient Access API return URL. It does not. The session
continues on the `connectAccessToken` your page passes at init.

### The credential submit sends the member email, not the user object

The add-carrier and fix-carrier submits (`POST` and `PUT
policy_holder_sdk/policy_holder`) sent `user`, the whole user object
with every policy holder on the member, although the server reads only
its email. They now send `user_email` in its place. The server already
accepts `user_email`, and the two-factor calls already send it. The
body no longer grows with the member's policy holders: with two
carriers it drops from about 2.2 KB to about 250 bytes.

No `init()` or callback change. `employer_id` and the credential
fields are sent as before.

## 0.8.7

### axios removed

The SDK no longer depends on axios. Its requests now go through a
small built-in client (`assets/sdk/services/http.ts`) that wraps the
browser's `fetch`. axios brought about 26 transitive packages
(`form-data`, `follow-redirects` and others) and was the source of
nearly every advisory against the shipped bundle. The runtime
dependency tree drops from 57 packages to 30, and
`npm audit --omit=dev` still reports 0 vulnerabilities.

What is unchanged on the wire:

* Every header name: `X-TPAStream-Token`, `X-SDK-Version`,
  `X-SDK-State-Id`, `X-Is-Demo`, `X-Connect-Access-Token`,
  `X-Tenant-Label`, `X-Tenant-Key`, the per-request `X-SDK-Page-Path`,
  and axios's `Accept: application/json, text/plain, */*`. The values
  are unchanged too, with one exception: after a token refresh,
  `X-Connect-Access-Token` carries the new token on every later
  request (see the fix below).
* URLs and query strings. Parameters are encoded exactly as axios
  1.20.0 encoded them, and `undefined` or `null` parameters are left
  out, as before.
* JSON bodies with `Content-Type: application/json`, and no body on
  GET.
* No timeout, and cookies only on same-origin requests (axios's
  `withCredentials: false` is fetch's `credentials: 'same-origin'`).
* The expired-token flow: one shared refresh, one replay, no loop,
  and one `onConnectAccessTokenExpired` notification per expiry
  cycle.

What an integrator can observe on the error object passed to
`handleFormErrors` (and to `doneGetSDK` when the first request fails):

* Unchanged: `message` (for example "Request failed with status code
  422", or "Network Error" when the server could not be reached),
  `code` (`ERR_BAD_REQUEST`, `ERR_BAD_RESPONSE`, `ERR_NETWORK`),
  `status`, `isAxiosError` (still `true`), `toJSON()`,
  `response.status`, `response.statusText`, `response.data`, and
  `response.headers` (a plain object with lower-cased names). A
  network failure still has no `response`.
* Changed: `error.name` is `SdkHttpError` instead of `AxiosError`.
* Changed: `error.request` (and the `request` in `handleFormErrors`'
  second argument) is a plain `{ method, url }` object instead of the
  browser's `XMLHttpRequest`. It is still present for every request
  that was sent.
* Changed: `error.config` keeps `method`, `url`, `baseURL`, `params`,
  `headers` and `data` (the JSON string sent), but `headers` is a
  plain object instead of an `AxiosHeaders` instance, and axios-only
  fields such as `timeout`, `adapter` and `transformRequest` are gone.
* `error instanceof AxiosError` was already `false` for integrators,
  because the SDK bundled its own copy of axios.

### Fix: a refreshed connect token is used by later requests

When `connectAccessTokenRefreshFn` returned a new token, axios stored
it in a default header that the `connectAccessToken` passed to
`init()` overrode. Only the replayed request carried the new token,
and every later request went out with the original one. On a
long-lived page that meant a refresh on almost every request after
the first expiry. Later requests now carry the new token, as the
[connect token guide](./docs/connect-access-token.md) describes.

The server's `X-Set-Connect-Access-Token` response header is not part
of this fix for embedded widgets. The API does not expose that header
to other origins, so a cross-origin embed cannot read it, under 0.8.6
or 0.8.7. Only a page on the API's own origin can.

### The fallback state id no longer uses `Math.random()`

The `X-SDK-State-Id` value comes from `crypto.randomUUID()`. Where
that is missing, the SDK now uses `crypto.getRandomValues()` instead
of `Math.random()`. Browsers on HTTPS pages are unaffected, because
they already took the `randomUUID` path.

### Fix: no second refresh for a slow request

A request sent with the old token could come back expired after
another request's refresh had already finished. The SDK then called
`connectAccessTokenRefreshFn` a second time, minting a token that was
not needed. It now retries that request once with the token it
already holds. The other guarantees are unchanged: at most one retry
per request, no loop, one `onConnectAccessTokenExpired` notification
per expiry cycle, and parallel requests still share one refresh.

## 0.8.6

### Security: axios and dompurify upgraded

The SDK's two runtime dependencies with published advisories move to
their first patched versions:

* **axios** 1.16.1 -> 1.20.0 (and its `form-data` dependency 4.0.5 ->
  4.0.6). Closes the axios advisories affecting 1.0.0 - 1.19.0 and
  GHSA-hmw2-7cc7-3qxx in `form-data`.
* **dompurify** 3.4.3 -> 3.4.17. Closes the advisories affecting
  <= 3.4.15. DOMPurify sanitizes the Terms of Use modal and the payer
  info articles before they render.

The package.json floors are now `axios ^1.20.0` and `dompurify
^3.4.17`, so a host app that installs `stream-connect-sdk` no longer
pulls vulnerable nested copies into its own lockfile. The query
strings the SDK sends are unchanged: every query parameter is a flat
string or number, and axios 1.16.1 and 1.20.0 encode them
byte-for-byte the same.

### Security: zod removed

`npm audit --omit=dev` reported a high advisory against zod 3.25.76
(GHSA-mrhx-c7xc-m3w5) whose only fix is zod 4. zod validated one
small form, the carrier credential form, so it is removed along with
`@hookform/resolvers` instead of being carried to a new major
version. A small built-in React Hook Form resolver
(`credentialsResolver.ts`) now applies the same rules: required and
optional text, password, date and select fields, boolean and numeric
fields, and the two consent checkboxes. Every error message the
member can see is unchanged. With zod gone, `npm audit --omit=dev`
reports 0 vulnerabilities. A plain `npm audit fix` also cleared the
build-time advisories in `@babel/core` and `postcss-selector-parser`,
so the full `npm audit` reports 0 as well.

### Saved host-site logins are no longer offered on the carrier form

The SDK runs inside the customer's page, so the browser's password
manager treated the carrier form as a login for the customer's own
site. A customer reported a member's saved login for their site being
filled into the carrier username and password fields. The password
field asked for `autocomplete="current-password"` and the username
field for `autocomplete="username"`. Both, and every other text field
on the form, now render `autocomplete="off"` plus the opt-out
attributes 1Password, LastPass, Bitwarden and Dashlane read
(`data-1p-ignore`, `data-lpignore`, `data-bwignore`,
`data-form-type="other"`), the same pattern the carrier picker
already used. `new-password` is deliberately not used, because Chrome
would then offer to generate a password for an existing carrier
login. The one-time-code field in the 2FA prompt keeps
`autocomplete="one-time-code"`.

### `X-SDK-Page-Path` is read per request

0.8.5 read the hosting page's pathname once, when the widget mounted.
0.8.6 reads it as each request is sent, so a single-page host that
routes the member to another view reports the page the widget is
actually on.

### Fix: resubmitting during 2FA no longer sticks on "Connecting…"

A member who submitted the same credentials again while that
validation was still running (for example, waiting on the
verification-method picker) was left on "Connecting…" until a page
reload. The server hands back the running task's id instead of
starting a new one, and the SDK replaced its entry for that id with a
fresh `pending` one, dropping the method list. The progress stream
for that id stayed open, but the server sends a step only when the
step changes, so the picker or code prompt never came back.

Adding a validation whose id is still live now keeps its current
step, method list and messages, and takes only the new token, email
and carrier. An entry that has already ended (success, failure or
"still working on it") is replaced as before, so a new stream opens
for it. `npm test` now also runs the reducer's unit tests
(`npm run test:unit`, Node's built-in runner).

## 0.8.5

### Broken logins surface on the entry screen (TPA-6662)

A member opening the widget in member-portal mode saw no signal that
any of their carrier logins were broken until they clicked into
"Manage your carriers", so broken logins sat unnoticed exactly where
the member already was. The entry screen's Manage tile now carries a
pill reading "X logins need attention", where X is the combined
critical + warning count from the same `severityFor` classification
the carrier list uses (a warning with a successful sync in the last
seven days still counts as healthy). The pill is red if any critical
problem exists, amber otherwise, and renders nothing at zero. The
count is computed from the policy holders already in widget state, so
it costs no extra request, and because the widget refetches member
state after each validation completes, fixing a login updates the
count without a reload.

### The widget reports the page it is mounted on (TPA-6661)

Cross-origin requests carry only the embedding page's origin; the path
never reaches the server. The SDK now sends the hosting page's
pathname as `X-SDK-Page-Path` on every request, and the backend stamps
(origin, path) per SDK token and tenant. That stamped location is what
lets fix-credentials emails link members of SDK-only tenants back to
the portal page that actually hosts the widget instead of a TPA Stream
portal they have never seen. Older backends ignore the header.

## 0.8.4

### Validations that outlive one stream connection keep reporting live

A member whose credential validation ran longer than a single progress
stream would watch live updates stop arriving, get "Still working on
it", and have no way forward except reloading the page. Nothing was
broken server-side: the SDK had simply stopped looking.

The server caps one SSE connection at about ten minutes
(`STREAM_DEADLINE_SECONDS`) and then emits a `timeout` event. That
deadline belongs to the connection, not to the validation:
`validate_credentials` runs up to 4800s, and the slow part is usually
the post-MFA claims pull, well after the member has done everything
asked of them. The runner treated `timeout` as the end of the story.

It now reattaches. On `timeout` it re-fetches the policy holder, takes
the still-active `task_id` and a freshly minted `task_token`, and
resubscribes: the same loop the Connect API docs describe for backend
callers. Up to ten reattaches, which spans the ~90-minute window the
backend keeps a validation observable for. Dropped connections take the
same path behind a 1s-to-15s backoff, so an SSE blip doesn't become a
retry storm across every member mid-validation.

When a reattach finds no active task the validation has almost
certainly finished, but that is not a good enough basis for telling a
member their carrier connected: the real outcome comes from the
validate-credentials GET, and only a terminal state finalizes.
`pending_async` remains the fallback for an unreachable backend or a
spent attempt budget.

Requires a backend that serves `task_id` + `task_token` on the
policy-holder GET (stream #15091, live 2026-07-29). Against an older
backend the reattach finds no token and the SDK falls back to the
previous `pending_async` behavior.

Verified end to end against a local stack with the per-connection
deadline shortened to 15s, driving the built-in test-2FA carrier: nine
connections, a distinct token on each, every reattach 15.3-15.4s apart,
and a `WAITING_FOR_TWO_FACTOR_CODE` emitted after a reattach rendering
live in the hero.

## 0.8.3

### Fix: carriers that ask for Date of Birth could never be connected

A member connecting a carrier whose credential form includes a **Date of
Birth** field — Medical Mutual and SimplePay Health — could not complete
enrollment. Whatever they typed was discarded before the request left the
browser, the backend rejected the submission as missing a required field
(HTTP 422), and the form came back with a red validation error. No input
format worked, because the value never reached the server at all.

The credential payload spread the carrier's form values first and then
re-pinned a handful of SDK-controlled fields on top. One of those was
`date_of_birth: values.dateOfBirth || null` — camelCase, which no carrier
schema emits — so it always evaluated to `null` and overwrote the real
value. The line was inherited from 0.7.x, where the spread order was
reversed and the member's value won; 0.8.0 inverted that order (so carrier
schemas can't clobber `payer_id` / `accept` / `tenants_accept`) and turned a
dead line into a data-destroying one. The re-pin is gone; `payer_id` and the
consent fields are still protected.

Date fields also render as a native date input now. Carrier schemas mark
them `{"type": "string", "format": "date"}`, which 0.8.x rendered as a bare
text box with no format hint even though the backend only accepts ISO
`YYYY-MM-DD`. The date input always produces ISO, so there is nothing left
to guess.

The React Native hook (`stream-connect-sdk-hook`) kept the 0.7.x spread
order and was never affected.

## 0.8.2

### Fix: 2FA-required carriers no longer dead-end on a false "Connected"

A member connecting a carrier that requires two-factor auth could land on
a "Connected/finished" screen and never see the **verification-method
picker or code entry** — the connection then silently failed when the
carrier's 2FA prompt timed out unanswered. This happened with
`realTimeVerification: false`: the SDK fell straight to the end widget and
**never opened the progress stream**, so the `WAITING_FOR_METHOD_CHOICE`
event had nothing listening.

The fix keys the realtime/listening flow off the presence of a live
validation task (the `taskId` + `taskToken` the credential submit returns)
rather than off `realTimeVerification`. A live task means the backend is
running an async validation that **may** require 2FA, and a 2FA-pending
connection can never be "submit-and-trust" finished — the member has to
act. The validation hero (method picker / code entry) and the SSE runner
now mount whenever a validation is active, so 2FA is reachable even when
the verification UI was opted out of. A page reload mid-2FA also resumes
the live task now. First-time, never-submitted `realTimeVerification:
false` users see no change.

### Patient Access API (OAuth) return is a toast, not a full-page stop

When a member finished connecting a carrier through its Patient Access
API (the OAuth redirect flow), they previously landed on a full-page
"Success!" end widget and had to click **"Add additional logins"** to
do anything else. That dead-end click is gone.

Both PAA variants now behave like the standard credential-submit flow:
on a successful connection the SDK drops a self-dismissing **"Connected"
card into the floating panel** and returns the member to the carrier
picker so they can immediately add another carrier. This applies to the
single-page redirect variant (which returns via
`?forceTPAStreamSdkEnd=1`) and the popup variant (which polls the interop
status). The single-page variant stashes the carrier name/logo across the
redirect so the toast can name it.

The explicit `forceEndStep` init option is unchanged — passing it still
routes straight to the end widget. Only the URL-driven PAA return changed.
When `realTimeVerification: false` (no floating panel), the PAA return
keeps the legacy end-widget behavior.

### Policy-holder status view + gated credential editing

Tapping an already-connected carrier in the fix-credentials list now
opens a **status view** first instead of dropping straight into the
sign-in form. A healthy/connected carrier shows its connection status,
last-synced time, masked username, and a **claim-sync summary** (claims
synced + most recent claim date), and keeps the username/password hidden
behind an explicit **"Update sign-in info"** button. PAA carriers show a
**"Reconnect"** action instead. A carrier that genuinely needs attention
(bad creds, etc.) still opens straight into the fix form. Adding a brand
new carrier is unchanged.

The claim-sync summary is fed by two new fields on the policy-holder SDK
GET response (`claims_synced_count`, `most_recent_claim_date`); aggregate
audit signals only — no per-claim provider / amount / diagnosis.

### Refuse to initialize on insecure (plain HTTP) host pages

`StreamConnect()` now checks `window.isSecureContext` at init and
refuses to mount the SDK if the host page is served over plain HTTP
from a non-loopback host. The browser-level secure-context check is
true on HTTPS and on the loopback hosts (`localhost`, `127.0.0.1`,
`[::1]`) — same set the new server-side CORS policy allows — so
local development against `vite`, `webpack-dev-server`, etc. is
unaffected.

The previous behavior on a plain-HTTP page was a generic
CORS-blocked error in the browser console on the first
`/sdk-api/*` request, with no actionable explanation. The SDK now
fails fast with a clear console error, calls the optional
`handleInitErrors` callback with the same message, and links to
the [origin-policy docs](https://developers.tpastream.com/connect/origin-policy)
explaining the requirement and how to fix it.

Members were never charged the network round-trip on a broken
plain-HTTP integration in the first place, so the practical effect
is shifting the error from "browser console mystery" to "init-time
diagnostic that names the problem."

## 0.8.1

### Handle expired connectAccessToken without a confusing error

Connect access tokens have a ~60 minute server-side TTL. Previously,
when a member left an SDK-hosting page open past that window and came
back to interact, the next API call failed with a misleading 422
error ("A connect access token can only be used once...") that
pointed integrators toward the wrong fix.

The SDK now detects the backend's expired-token shape
(`{status: 422, error_code: "expired_connect_token"}`) via an axios
response interceptor. **What happens next depends on how you wire
it** — there's no zero-config auto-recovery because only your server
holds the SDK secret key needed to mint a new token:

* **Recommended: wire `connectAccessTokenRefreshFn`** — a new init
  option that points at a refresh endpoint on your server. The SDK
  calls it for a fresh token, swaps it into the
  `X-Connect-Access-Token` header, and retries the failed request
  transparently — the member sees no error. Multiple parallel failed
  requests share a single refresh attempt (stampede guard). See
  [`docs/connect-access-token.md` → Refreshing an expired
  token](./docs/connect-access-token.md#refreshing-an-expired-token-081)
  for the server-side endpoint pattern (Flask + Express examples)
  and the SDK-side wiring.
* **Fallback: wire `onConnectAccessTokenExpired`** — a new init
  callback that fires when no refresh hook is wired or the refresh
  rejected. Use to render a "session expired, please reload" UI on
  the host page. Also dispatched as a
  `tpastream-connect-token-expired` CustomEvent on `window` for
  global listeners. Coalesced to one notification per expiry cycle.
* **No wiring at all**: the only change you see is a cleaner
  server-side error message in the existing error-handler chain
  (`handleFormErrors` etc.). The 422 still bubbles up; the member
  still has to reload the page to recover.

See [`docs/client-usage.md`](./docs/client-usage.md) for the option
reference.

## 0.8.0

### Look and feel

* Polished default appearance: cards, generous whitespace, system-font
  stack, accessible focus rings. No host-page CSS required; the SDK
  is visually self-contained.
* New `theme.primaryColor` init option (hex like `#2563eb`) recolors
  buttons, links, focus rings, and progress bars. See
  [`docs/theme.md`](./docs/theme.md).

### Stack

* React 19, full TypeScript port.
* Tailwind utility classes with the `tpa-` prefix to avoid host-page
  collisions. The reset + theme variables are wrapped under
  `.tpa-sdk-root` so they don't leak outside the SDK subtree; the
  utility classes themselves are prefixed but global, so a host page
  that already uses `.tpa-*` class names would still collide (none
  observed in real customer integrations).
* Headless UI primitives for accessible Dialog and Combobox.
* React Hook Form + Zod for the carrier credential form.
* **Removed dependencies**: `@fortawesome/*`, `font-awesome`,
  `react-jsonschema-form`, `react-popup`, `react-select`,
  `react-highlight-words`, `query-string`, `@babel/polyfill`,
  `regenerator-runtime`.

### Credential validation

* Server-Sent Events stream replaces polling. State transitions
  arrive as they happen instead of on a 5-second cadence.
* Backed by the new `/v3/sdk/progress/<task_id>/stream` endpoint.
  Auth is a short-lived task-scoped JWT minted by the Flask
  credential-submit endpoint and forwarded as a `?token=` query
  param on the SSE subscription. The token is audience-locked to
  `sdk:sse:progress`, bound to `(user_id, task_id)`, and expires
  after 10 minutes.
* Multiple validations can run in parallel; each owns its own SSE
  subscription. The credential-submit response also returns a
  `task_token` field for SDK consumers.

### MFA / 2FA

* Inline in the validation hero element. Method picker, code entry,
  and error handling all render in the hero card without a modal hop
  or full-screen swap. See [`docs/two-factor.md`](./docs/two-factor.md).

### Terms of Use

* Renders as a Dialog overlay portal instead of replacing the
  credentials form. Form state survives the round trip; no formData
  ferrying required. The inline "Terms of Use" link is `tabIndex={-1}`
  so keyboard users cycle straight from the consent checkbox to the
  next form control.

### Init() options

* `realTimeVerification` default is unchanged from 0.7.7 (still
  `true`). Transport changed (SSE replaces polling); the UI is now
  non-blocking. Pass `realTimeVerification: false` explicitly to
  skip the validation UI.
* `enableInterop` deprecated in favor of `enablePatientAccessAPI`.
  Legacy name keeps working indefinitely; using it logs a one-time
  `console.warn`.
* `enableInteropSinglePage` deprecated in favor of
  `enablePatientAccessAPISinglePage`. Same indefinite-support rule.
* **Default change**: `enablePatientAccessAPI` now defaults to `true`
  (was implicitly `false` in 0.7.x). PAA-routed payers (those with
  `supports_interoperability_apis: true` — Anthem, UHC Interop, Kaiser
  Interop, Empire BCBS API, etc.) take the OAuth-popup branch
  automatically; the old fallthrough rendered `interoperability.OnBoard`
  with `interoperability_refresh_token` as a user-visible text input,
  which no real user could fill (the OAuth callback populates that
  field server-side). Customers who explicitly pass
  `enablePatientAccessAPI: false` (or `enableInterop: false`) keep
  the legacy behavior.
* `enablePatientAccessAPISinglePage` remains default `false`. Turning
  it on changes the OAuth flow from popup to full host-page redirect
  and would silently lose host-page state for popup-flow customers, so
  it stays opt-in.

### Headless bundle (new)

* `stream-connect-sdk/headless` subpath export ships the same SDK
  without the bundled Tailwind stylesheet (~27 KiB smaller). For
  customers who drive every step themselves via the renderXxx
  callbacks and don't want our utility-class CSS in their host page.
  Same StreamConnect function, same auth, same SSE/2FA pipeline; the
  only difference is whether `tailwind.css` is imported at module
  load. See [docs/headless.md](./docs/headless.md).
* `realtimeTimeout` and `maxRetries` are accepted but `@deprecated`
  no-ops (both were knobs for the deleted polling loop).
* `fixCredentials` is accepted but `@deprecated` and ignored.
  Member-portal mode is now derived automatically from the presence
  of `connectAccessToken` (which was already a hard backend
  requirement for the fix-credentials endpoint, so token presence
  was always the de-facto gate). Passing `fixCredentials` logs a
  one-time `console.warn`; integrators should drop it from their
  init() call.
* `userSchema` is still accepted but no longer drives form rendering.
  Customer-supplied keys are forwarded into the credential-submit
  payload as extra fields; a console warning fires once per init if
  `userSchema` is non-empty.
* All other init() options keep the same shape and names: `done*`
  callbacks, the three `render*` toggles, `theme`, `_overrideBaseUrl`,
  `forceEndStep`, etc.
* **New**: `theme.primaryColor`.
* **New**: `enablePatientAccessAPI` and `enablePatientAccessAPISinglePage`.

### Migration notes

See [`docs/migration-0.7-to-0.8.md`](./docs/migration-0.7-to-0.8.md)
for the full upgrade story. The short version:

* Default render path: new appearance applies automatically; no code
  changes needed.
* Custom render props (`renderChoosePayer={false}` /
  `renderPayerForm={false}` / `renderEndWidget={false}`): data shape
  passed into your components is unchanged.
* Bootstrap CSS is no longer needed on the host page.
* 0.7.x remains supported on the CDN for integrators not ready to
  upgrade.

## 0.7.7

* Fix-Credentials no longer white-screens when a member's carrier
  isn't in the loaded payer list; the tile renders disabled with an
  explanatory message and EnterCredentials is null-safe against a
  missing streamPayer.
* Log SDK version (`TPAStream Connect SDK v0.7.7`) on entry-point
  load.
* Migrate `EnterCredentials.componentWillMount` to constructor
  (removes React deprecation warning).
* Tighten loose-equality comparisons in `interoperability-payer-form`
  and `sdk` setStep4.
* Remove leftover dev `console.log` from interoperability polling.
* Tests added for `card`, `choose-payer`, `fix-credentials`,
  `payer-info`, `select-enroll-process`, `payer-images`, and
  `enter-credentials`.
* Dependency security: `npm audit fix` for moderate-severity
  transitive advisories.
* **`axios` bumped from `^0.21.1` to `^1.7.9`** (major version). The
  1.x line carries breaking changes (default `transformResponse`,
  error object shape, `crossdomain` / `Cookie` removal,
  `paramsSerializer`, response header casing). All in-SDK consumers
  of `sdkAxios` were audited:
  * Request shapes: all `.get/.post/.put` calls use the
    `(url, body, { params })` style supported in 1.x; no calls pass
    `transformResponse` or `paramsSerializer`.
  * Response handling: consumers read `response.data.data.<field>`
    only; `.data` JSON-parse path is unchanged in 1.x.
  * Error handling: `error.response.data.message` is unchanged in
    1.x.
  * Request defaults: phantom `crossdomain: true` removed (was a
    no-op axios silently dropped);
    `defaults.headers['X-Connect-Access-Token']` migrated to
    `defaults.headers.common['X-Connect-Access-Token']` per the 1.x
    convention.
  * No header reads in consumer code, so the response-header-casing
    change is not a risk.
  * Any host page that wraps `sdkAxios` externally and inspects axios
    internals would be the only remaining surface to verify.
* **`jquery` removed as a dependency**. The single use in
  `entries/sdk.jsx` (`$(document).ready`) was replaced with a vanilla
  `onDOMReady` helper. Embedding pages that bring their own jQuery
  are unaffected; pages that relied on the SDK to load jQuery for
  them now need to load it themselves (no evidence any did).

## 0.7.6

* Surface the carrier's specific error message in the
  interoperability payer form.

## 0.7.5

* Autofill username on fix credentials if it exists.

## 0.7.4

* Fix invalid message with 2fa-only carriers.

## v0.7.3

* Add `logo_url` to the `doneCreatedForm` callback.

## v0.7.2

* Change button language to account for redirects.

## v0.7.0

* Add fix-credentials flow for interop migrating login problem.
* Aggressively expire AccessTokens and handle redirect with new
  tokens passed in interop.

## v0.6.9

* Add `realtimeTimeout` to allow configuration around the
  validate-credentials wait time for MFA / normal validate crawls.
* Fix bug with 2fa end where screen would flicker.

## v0.6.8

* Add webview delegation init option. Allows an implementor to handle
  the final part of redirection themselves.
* Add `forceEndStep` init option.

## v0.6.7

* Open a new payer window when entering credentials for a patient
  access API.

## v0.6.4

* Hotfix URL issues with improper routing.

## v0.6.3

* Add interoperability payer flag and redirect URL.

## v0.6.2

* Bump version and have better npm ignore.

## v0.6.1

* Add payer blogs. See `includePayerBlogs` in client-usage
  documentation.
* Various bug fixes in SDK-Hooks.
* Fix SDK flow bug which caused page to stop rendering on multiple
  login inputs. Related to AIV which is now deprecated.
* Various package updates.
* Remove auto version injector. Deprecated. TPAStream devs must now
  manually update the version file.

## v0.5.5

* Add ability to implement custom widgets for payer form and the end
  widget.

## v0.5.4

* Fix bug where single-payer employers won't render.

## v0.5.3

* Add config error page.
* Make state transfer through terms-of-service widget.

## v0.5.2

* Fix issue with Anthem security questions.

## v0.5.1

* Add two-factor-authentication handling.

## v0.5.0

* Fix bug with SDK demo mode where final page won't load.

## v0.4.8

* Add individual endpoints for payer and terms of service.
* Separate the versions of the API and create a version manager.
* Drastically improve initial endpoint load time by bringing down
  less info.

## v0.4.7

* Add versioning to the CDN provider.
* Append version to all request headers for the underlying API to
  read.
