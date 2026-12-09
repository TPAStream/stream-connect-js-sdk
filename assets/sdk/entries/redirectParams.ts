/**
 * Read, and remove from the address bar, the parameters a Patient Access
 * API return can put on the host page's URL:
 *
 *  - `accessToken`: a connect access token, in the URL fragment
 *    (`#accessToken=...`) or, deprecated, in the query string
 *    (`?accessToken=...`). A fragment is never sent to the host's web
 *    server, so it stays out of the host's access logs; a query string
 *    is not. The fragment wins when both are present. The query form
 *    is read exactly as 0.8.8 read it (the first value), and one
 *    console warning asks the integrator to move to the fragment.
 *  - `?forceTPAStreamSdkEnd=1`: set on the return address the SDK builds
 *    in setStep4 when `enablePatientAccessAPISinglePage` is on. It flags
 *    the single-page OAuth return.
 *
 * Every copy of `accessToken` is removed, whether or not it is used, and
 * the rest of the query string and fragment is kept as it was. The URL is
 * rewritten with history.replaceState, not pushState, so the back button
 * cannot return to the token-bearing URL.
 */

export interface RedirectLocation {
  pathname: string;
  search: string;
  hash: string;
}

export const QUERY_TOKEN_WARNING =
  '[stream-connect-sdk] The "?accessToken=" query-string form of the connect access token is deprecated. It still works in this version but will stop working in a future version. Pass the token in the URL fragment instead ("#accessToken=..."): a query string reaches your web server\'s logs, a fragment does not. See https://github.com/TPAStream/stream-connect-js-sdk/blob/master/docs/migration-0.8-to-0.9.md';

export interface RedirectWindow {
  location: RedirectLocation;
  history: Pick<History, 'replaceState'>;
}

export interface RedirectParams {
  accessToken: string | null;
  shouldForceEnd: boolean;
}

// True when the access token this page load uses was taken from the
// deprecated query string (the fragment had none). The HTTP client reads
// it to mark its X-SDK-Version header, so TPA Stream can count pages
// still on the deprecated form. It holds a yes or no, never the token.
// Reset on every call to consumeRedirectParams, so it follows the page
// load that last consumed the URL.
let tokenTakenFromQuery = false;

export const usedQueryToken = (): boolean => tokenTakenFromQuery;

// The token as one `&`-separated pair anywhere in the fragment: right
// after the `#`, after a `?` (a hash-routed page such as `#/enroll?x=1`),
// or after an `&`. The separator before it is kept in group 1.
const FRAGMENT_TOKEN = /(^#|[?&])accessToken=([^&]*)/;

const decode = (value: string): string => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

/**
 * Remove the `accessToken` pair from a fragment, leaving every other
 * character of it unchanged. Returns the token (or null) and the new
 * fragment, which is '' when nothing else was in it.
 */
const takeFragmentToken = (
  hash: string
): { token: string | null; hash: string } => {
  const match = FRAGMENT_TOKEN.exec(hash);
  if (!match) {
    return { token: null, hash };
  }
  const separator = match[1] ?? '';
  const before = hash.slice(0, match.index + separator.length);
  let after = hash.slice(match.index + match[0].length);
  if (after.startsWith('&')) {
    after = after.slice(1);
  }
  let rest = before + after;
  if (after === '' && (rest.endsWith('&') || rest.endsWith('?'))) {
    rest = rest.slice(0, -1);
  }
  if (rest === '#') {
    rest = '';
  }
  return { token: decode(match[2] ?? ''), hash: rest };
};

export const consumeRedirectParams = (win: RedirectWindow): RedirectParams => {
  const search = new URLSearchParams(win.location.search);
  const queryToken = search.get('accessToken');
  const shouldForceEnd = !!search.get('forceTPAStreamSdkEnd');
  const fragment = takeFragmentToken(win.location.hash);

  let mutated = fragment.hash !== win.location.hash;
  if (search.has('accessToken')) {
    console.warn(QUERY_TOKEN_WARNING);
    search.delete('accessToken');
    mutated = true;
  }
  if (shouldForceEnd) {
    search.delete('forceTPAStreamSdkEnd');
    mutated = true;
  }
  if (mutated) {
    const qs = search.toString();
    win.history.replaceState(
      null,
      '',
      win.location.pathname + (qs ? `?${qs}` : '') + fragment.hash
    );
  }

  tokenTakenFromQuery = !fragment.token && !!queryToken;

  return {
    accessToken: fragment.token || queryToken || null,
    shouldForceEnd
  };
};
