# stream-connect-sdk docs

Reference for the 0.9 SDK. Start with the quickstart and the migration
guide; reach for the rest as needed.

## Getting started

* [Quickstart](./quickstart.md): minimal HTML page that mounts the
  SDK, step-by-step (plus Android / iOS / React Native WebView patterns)
* [Migration: 0.7 to 0.8](./migration-0.7-to-0.8.md): what changed,
  what's deprecated, what stayed the same
* [Client Usage](./client-usage.md): full reference for every init
  option and lifecycle callback

## Feature deep dives

* [SDK Flow](./sdk-flow.md): the wizard step machine (choose-payer,
  enter-credentials, real-time validation, end widget)
* [Theme](./theme.md): `theme.primaryColor` and what it does (and
  doesn't) recolor
* [Two-Factor Authentication](./two-factor.md): inline MFA in the
  hero element, what state transitions look like, what can go wrong
* [Fix Credentials](./fix-credentials.md): the per-carrier
  status-badge view (entered automatically when `connectAccessToken`
  is supplied at init)
* [Patient Access API (Interop)](./interop.md): carriers that
  authenticate via redirect to the carrier site instead of inline
  credentials
* [Headless mode](./headless.md): driving every step yourself with
  your own UI; using the `stream-connect-sdk/headless` bundle that
  ships without our stylesheet

## Security

* [Connect Access Token](./connect-access-token.md): server-side
  minting of `connectAccessToken` for fix-credentials and other
  advanced flows

## Reference

* [Errors](./error.md): error messages grouped by where they originate
  in the SDK lifecycle (init, cred-submit, SSE, MFA)
* [FAQ](./faq.md)

## Other packages in this repo

* `stream-connect-sdk-hook` (v0.6.2): the React Native hook package was
  **removed** from this repository in 0.9.0. Embed the main SDK in a
  WebView instead; see
  [Quickstart > Mobile](./quickstart.md#mobile-android-ios-react-native).
  The published 0.6.2 tarball still installs but receives no updates.
* [Migrating from 0.8 to 0.9](./migration-0.8-to-0.9.md)
