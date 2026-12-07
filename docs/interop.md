# Patient Access API (Interop)

TPAStream supports carrier Patient Access APIs for SDK users. Instead of collecting carrier credentials inline, the user authenticates on the carrier's own website and TPAStream receives a 90-day access token that it uses to harvest the data. The init option that enables this flow is **`enablePatientAccessAPI`**.

> Renamed in 0.8. The option was originally called `enableInterop`; both names still work indefinitely. Passing `enableInterop` logs a one-time console deprecation warning but otherwise behaves identically. New integrations should use the canonical name.

## Client Usage
When `enablePatientAccessAPI` is set and your tenant / token is configured within TPAStream as Patient Access API-compliant, the SDK exposes payers that authenticate via a redirect to the payer website instead of an inline credentials form.

Here's how the flow goes at a top level:

![Patient Access API Flow](interop-screenshots/InteropSDKFlow.png)

As shown above, the user is sent to a new window on the payer's website, completes authentication there, and the SDK detects the connection back to TPAStream and continues normally.

## Step by step

### Popup variant (the default)

1. The member chooses a Patient Access API carrier. The SDK shows a "Connect to *carrier*" form with a single button instead of username and password fields.
2. The member presses the button. The SDK asks TPAStream to start the connection, then opens the carrier's sign-in page in a new window (`window.open`, with the opener link cut so the carrier page cannot reach your page). Pressing a button is what lets the browser open the window. If the browser blocks it, the form shows "Your browser blocked the carrier sign-in window. Please allow popups for this site and try again." and the member can press the button again.
3. While the member signs in, the SDK asks TPAStream every 5 seconds whether the connection finished. Your page stays where it is and keeps its state.
4. When TPAStream reports success, the SDK shows a self-dismissing "Connected" toast and returns the member to the carrier picker. With `realTimeVerification: false` there is no panel, so the SDK shows the end widget instead. `doneEasyEnroll` fires once either way.
5. If the window reads as closed while TPAStream has no answer yet, the button works again and a short warning asks the member to try again if they closed it before finishing. The check keeps running: a carrier sign-in page that sends a `Cross-Origin-Opener-Policy` header makes a window that is still open read as closed, and a member who finishes signing in is still connected. The SDK stops checking after two hours without an answer (as long as TPAStream keeps an unfinished connection), when the widget is removed from the page, and before a second press starts a new check. No callback fires for either warning.

### Single-page variant, step by step

1. Steps 1 and 2 are the same, except the current tab goes to the carrier's sign-in page. Your page is unloaded.
2. The carrier sends the member back to your page's address (origin, path and query string) with `forceTPAStreamSdkEnd=1` added. The address the SDK builds has no fragment.
3. Your page loads again and mounts the SDK again. Because the page was reloaded, it must pass a connect access token at init, as on any page load: mint a fresh one on your server when you render the page. TPAStream does not add a token to the return address. See [Connect Access Token](./connect-access-token.md). If you do pass a token in the address, use the fragment form (`#accessToken=...`). The query-string form (`?accessToken=...`) still works in 0.9.0 but is deprecated and will be removed in a later version.
4. The SDK removes `forceTPAStreamSdkEnd` from the address bar, shows the "Connected" toast (or the end widget with `realTimeVerification: false`) and returns the member to the carrier picker.

### Inside a mobile WebView

Keep the whole round trip in the same WebView; do not hand the carrier page to the system browser, because the SDK's state would be lost. The simplest path is the single-page variant in the same WebView: the return address loads your SDK page again, which mounts the SDK with the `connectAccessToken` your page passes at init. If your app must intercept the return itself, set `webViewDelegation: true`: the final redirect then goes to `/patientaccessapi/sdk-interop-done-delegation/<state>/<ph>` for your app to read, and `entrySdkStateId` carries the SDK's state id across the round trip (both are described in [Client Usage](./client-usage.md#internal--dev-only)). Allow the carrier's sign-in page to load in the WebView (for `react-native-webview`, `originWhitelist={['*']}`). The WebView examples are in [Quickstart > Mobile](./quickstart.md#mobile-android-ios-react-native).

## Single-page variant

Pass **`enablePatientAccessAPISinglePage`** instead of (or in addition to) `enablePatientAccessAPI` to perform the redirect in the current tab rather than opening a new window. When both are set, single-page wins.

The legacy alias `enableInteropSinglePage` is also still accepted with the same deprecation-warning treatment.

## Redirect query parameters

After the carrier redirect completes, the SDK reads two URL parameters automatically on load:

* `accessToken`: `app.tpastream.com` does not add one. If a return URL carries one in the fragment (`#accessToken=...`, from 0.8.8), the SDK uses it in place of `connectAccessToken`. The query-string form (`?accessToken=...`) is deprecated: it still works in 0.9.0 (the SDK uses it, removes it from the address bar and logs one console warning) and will be removed in a later version. When both are present, the fragment wins.
* `?forceTPAStreamSdkEnd=1`: set in the single-page variant to flag the OAuth return. As of 0.8.2 the SDK shows a self-dismissing "Connected" toast in the floating panel and returns the member to the carrier picker (so they can add another carrier) rather than the full-page end widget. When `realTimeVerification: false` (no panel), it falls back to the end widget. The explicit `forceEndStep` init option is unaffected and still routes to the end widget.

Both are stripped from the URL via `history.replaceState` so they cannot leak via browser history or autofill. See [Client Usage > Redirect query parameters](./client-usage.md#redirect-query-parameters-patient-access-api) for the full mechanics.

## See also

* [Connect Access Token](./connect-access-token.md): how the
  connect access token reaches the session after a carrier return
* [Fix Credentials](./fix-credentials.md): Patient Access API carriers
  show up in the same fix-credentials list with the same status badges
  as inline-credential carriers
