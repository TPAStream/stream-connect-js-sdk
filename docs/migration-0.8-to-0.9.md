# Migrating from 0.8.x to 0.9

The 0.9 release removes a few things that did nothing or were unsafe in 0.8.x, and deprecates one. A page written for 0.8.8 keeps working on 0.9.0 without a code change. This document lists each change and what to do about it. Pin the new version when you are ready: `sdk-v-0.9.0.js`.

## Deprecated

These still work in 0.9.0 and will be removed in a later version.

### The `?accessToken=` query-string form

In 0.8.8 the SDK started reading a connect access token from the URL fragment (`#accessToken=...`), and kept reading the old query-string form (`?accessToken=...`) for integrations that used it. In 0.9.0 **both forms still work**, but the query-string form is deprecated and will stop working in a future version. The fragment is the documented form.

A query string is sent to your web server and can appear in its access logs and in `Referer` headers. A fragment is never sent to the server, so it stays out of both.

If a page loads with `?accessToken=...` in its URL, the SDK does what 0.8.8 did:

- uses the token, in place of the `connectAccessToken` init option (when the fragment also carries a token, the fragment wins);
- removes every copy of it from the address bar with `history.replaceState`, keeping the other query parameters and the fragment, so it does not linger in the address bar or in the browser history.

New in 0.9.0, it also logs one `console.warn` saying the query form is deprecated and pointing to this guide.

From 0.9.1, the SDK also reports use of the deprecated form through its version header: when it took the token from the query string, `X-SDK-Version` is sent as `0.9.1+query-token` instead of `0.9.1`. The marker is a fixed word. It carries no token and no personal data, and a page that uses the fragment form is not marked.

What to do: wherever you build a URL that carries the token, put it after a `#` instead of after a `?`.

```
before:  https://your-site.example/enroll?accessToken=<token>
after:   https://your-site.example/enroll#accessToken=<token>
```

The token that TPAStream's own Patient Access API return flow uses is not affected: `app.tpastream.com` does not put a token on the return URL, and the session continues on the `connectAccessToken` your page passes at init. See [Connect Access Token](./connect-access-token.md) and [Client Usage > Redirect query parameters](./client-usage.md#redirect-query-parameters-patient-access-api).

## What changed

### `realtimeTimeout`, `maxRetries` and `fixCredentials` are removed

These three init options have done nothing since 0.8.0 and only logged a deprecation warning.

| Option | Why it is safe to drop |
|---|---|
| `realtimeTimeout` | The validation timeout is server-side (the progress stream has a deadline of about 10 minutes). |
| `maxRetries` | The 0.8 SDK has no client-side retry setting. |
| `fixCredentials` | Member-portal mode is derived from the presence of `connectAccessToken`. |

Passing them does **not** throw. The SDK ignores unknown init options, so an old init object keeps working; the deprecation warning is gone. Remove them at your convenience. If you use TypeScript with the SDK's types, delete them from your init object, because the types no longer declare them.

`isDemo`, `enableInterop` and `enableInteropSinglePage` are **not** removed.

### The React Native hook is removed from the repository

The `sdk-hook/` package (`stream-connect-sdk-hook`) could not be built: it imported a `shared` directory that the 0.8 rewrite deleted. It is removed from this repository, along with its docs. The published 0.6.2 package on npm still installs but gets no updates.

What to do: embed the web SDK in a WebView and forward callbacks to the native app with `postMessage`. See [Quickstart > Mobile](./quickstart.md#mobile-android-ios-react-native).

## Error callback redaction

In 0.9.0 the SDK removes secrets from every HTTP error before your page sees it. This covers the error passed to `handleFormErrors` (and its second argument, `{ response, request, config }`) and the error passed to `doneGetSDK` when the initial bootstrap request fails.

- The request body's values no longer appear. `config.data` is still a JSON string with the same field names, but every value is `[redacted]` (for example `{"username":"[redacted]","password":"[redacted]",...}`), so `JSON.parse(config.data)` still works. A body that is not a JSON object is the string `[redacted]`. For a credential submit, that body held the member's carrier username, password and security answers.
- Secret headers and query parameters read `[redacted]`: `X-TPAStream-Token`, `X-Connect-Access-Token`, `X-Tenant-Key`, and any name that contains `auth`, `cookie`, `token`, `secret`, `passw`, `key`, `session`, `credential` or `signature`. Other headers, such as `X-SDK-Version`, keep their values.
- The status, the URL and the server's response (`response.data.message`) are unchanged.

The redacted error is safe to log or send to an error reporter, including with `JSON.stringify(error)`.

What to do: if your code reads values from `config.data` (or `error.config.data`) on one of these errors, stop. It keeps running, but every value now reads `[redacted]`, not what the member submitted. Use `response.status` and `response.data.message` to tell what failed. If you need to know which carrier the member was submitting for, record `payer_id` from `donePostCredentials`, and never the credentials. See [`handleFormErrors`](./client-usage.md#handleformerrors).

## Callback timing

This section matters only if you drive a step yourself by setting `renderChoosePayer`, `renderPayerForm` or `renderEndWidget` to `false` and reacting to `doneStep3`, `doneStep4` or `doneEasyEnroll`. The built-in widgets are not affected. No callback name, argument or option changed. Only the number of calls changed.

### What was wrong in 0.8.x

With one of those render options set to `false`, 0.8.x called the matching callback from inside the SDK's render function. Every re-render called it again: a live-validation progress update, or the terms overlay opening, was enough. If your callback mounts your own picker, form or end screen, that screen was thrown away and rebuilt on every call. A popup Patient Access API carrier with `realTimeVerification: false` also fired `doneEasyEnroll` twice.

### What happens in 0.9.0

The callbacks fire once, right after the step appears and before the browser paints.

| Callback | When it fires in 0.9.0 |
|---|---|
| `doneStep3` (carrier picker) | Once each time the member enters the step. It fires again only while the member stays on the picker **and** the data it hands you changes by value: `usedPayers`, `dropDown`, the carrier list or the employer. Typically a validation finishes in the background and the carrier joins `usedPayers`. A refetch that returns equal data does not fire it. Re-renders for validation progress or the terms overlay do not fire it. |
| `doneStep4` (credentials or Patient Access API form) | Once per chosen carrier. Going back and choosing the same carrier again fires it again. |
| `doneEasyEnroll` (end of the flow) | Exactly once per completed enrollment. |

How many times `doneEasyEnroll` fires per completed enrollment:

| Carrier | `realTimeVerification` | End widget | 0.8.x | 0.9.0 |
|---|---|---|---|---|
| Popup (Patient Access API) | true | enabled | 1 | 1 |
| Popup (Patient Access API) | true | disabled | 1 | 1 |
| Popup (Patient Access API) | false | enabled | 2 | 1 |
| Popup (Patient Access API) | false | disabled | 2 or more | 1 |
| Credentials | true | enabled | 1 | 1 |
| Credentials | true | disabled | 1 | 1 |
| Credentials | false | enabled | 1 | 1 |
| Credentials | false | disabled | 1 or more | 1 |

For a credentials carrier, the one call comes from the live validation when the backend starts a task, and from the end widget otherwise. A popup carrier with `realTimeVerification: true` ends on a "Connected" toast, not the end widget.

The functions the SDK hands you in those payloads (`choosePayer`, `toggleTermsOfUse`, `returnToChoosePayer`, `validateCreds`, `returnFlowFunction`) are now stable: the reference you receive at step entry keeps working, and always acts on the SDK's latest state. For example, a `toggleTermsOfUse` you saved at step entry can still close the terms overlay.

What to do:

- If you deduplicated these callbacks yourself (a flag, a debounce, a check that your screen is already mounted), you can keep that code. It is harmless.
- If you relied on `doneStep3` firing again after every re-render, for example to refresh your own list, read the fresh data from the next `doneStep3` call. It still comes when the data you are given changes.
- Do not expect `doneStep4` again when the member only types in the form or opens the terms: it fires on entering the step.

### The popup carrier status check

A Patient Access API carrier that opens in a popup (the default, without `enablePatientAccessAPISinglePage`) makes the SDK ask the server every 5 seconds whether the member finished. In 0.8.x, if the member closed the popup, the button stayed on "connecting" and a second submit started a second check. In 0.9.0 the check:

- stops after two hours, as long as the server keeps an unfinished connection;
- stops when the widget unmounts, and before a new submit starts another check.

When the popup reads as closed and the server has no answer yet, the button works again and a short warning asks the member to try again if they closed the window before finishing. The check keeps running, because a carrier sign-in page that sends a `Cross-Origin-Opener-Policy` header makes a popup that is still open read as closed. A member who finishes signing in is still connected. When the check gives up after two hours, a short warning says the carrier did not answer in time. No callback fires for either warning.

## Other changes that need no action

These change what the widget does or what an unusual setup sees. Integrators who use the widget as documented need do nothing.

- **Carrier help articles and the Terms of Use come from the server as sanitized HTML.** The widget shows `article_html` (carrier help articles, when `includePayerBlogs` is set) and `sanitized_html` (Terms of Use). If a field is missing or empty it shows the plain `article` or `text` as text, line breaks kept. The SDK no longer bundles DOMPurify or a Markdown renderer. If your own UI shows `streamPayer.blogs[]` from `doneCreatedForm`, or fetches the terms yourself, use `article_html` and `sanitized_html`, show `article` and `text` only as text, and never insert `html_string`: it is not sanitized. Nothing the SDK passes to your callbacks changed.
- **`_overrideBaseUrl` accepts only `https://` addresses and paths on the host page.** Plain `http://` is accepted only for `localhost`, `127.0.0.1` and `[::1]`. Anything else is ignored with a console warning and the SDK uses the production API. It is an internal option, so a sandbox or test page that points it at a plain `http://` host must move to https.
- **The credentials form no longer carries typed values to another carrier.** A member who typed credentials, opened "View Terms of Use", went back and chose a different carrier used to see the first carrier's username and password filled in. The form now keeps its values only while it stays on screen, and an empty form appears when the member goes back and chooses any carrier.
- **Console output is quieter.** A failed request logs only its message and status, not the whole error object.

## What you do NOT need to do

- You do not need to change `connectAccessToken`, `apiToken` or `sdkToken`.
- You do not need to change anything if you never put a token in the page URL's query string, never passed the three removed options, never used the React Native hook, never read values from `config.data` on an error object, and never use `renderChoosePayer`, `renderPayerForm` or `renderEndWidget` with `false`.
- A page that does put `?accessToken=...` in its URL keeps working in 0.9.0. Move it to the fragment before the query form is removed.
- You do not need to add anything for the server-sanitized HTML. It needs no init option, header or setting.
