import assert from 'node:assert/strict';
import { test } from 'node:test';
import { consumeRedirectParams } from './redirectParams.ts';

// Run with `npm run test:unit` (node --test). Node strips the types.

/** A fake window whose replaceState records each URL it was given. */
const fakeWindow = (url: string) => {
  const parsed = new URL(url, 'https://customer.example');
  const replaced: string[] = [];
  return {
    replaced,
    win: {
      location: {
        pathname: parsed.pathname,
        search: parsed.search,
        hash: parsed.hash
      },
      history: {
        replaceState: (
          _data: unknown,
          _unused: string,
          next?: string | URL
        ) => {
          replaced.push(String(next));
        }
      }
    }
  };
};

test('reads the token from the fragment and clears it', () => {
  const { win, replaced } = fakeWindow('/enroll?step=4#accessToken=tok.en.1');

  const params = consumeRedirectParams(win);

  assert.equal(params.accessToken, 'tok.en.1');
  assert.equal(params.shouldForceEnd, false);
  assert.deepEqual(replaced, ['/enroll?step=4']);
});

test('keeps the rest of the fragment, including a hash route', () => {
  const cases: Array<[string, string]> = [
    ['/p#accessToken=t&tab=2', '/p#tab=2'],
    ['/p#tab=2&accessToken=t', '/p#tab=2'],
    ['/p#a=1&accessToken=t&b=2', '/p#a=1&b=2'],
    ['/p#/enroll?accessToken=t', '/p#/enroll'],
    ['/p#/enroll?x=1&accessToken=t', '/p#/enroll?x=1']
  ];
  for (const [url, expected] of cases) {
    const { win, replaced } = fakeWindow(url);
    assert.equal(consumeRedirectParams(win).accessToken, 't', url);
    assert.deepEqual(replaced, [expected], url);
  }
});

/** Capture console.warn calls made while `fn` runs. */
const captureWarnings = <T>(fn: () => T): { result: T; warnings: string[] } => {
  const warnings: string[] = [];
  const original = console.warn;
  console.warn = (...args: unknown[]) => {
    warnings.push(args.join(' '));
  };
  try {
    return { result: fn(), warnings };
  } finally {
    console.warn = original;
  }
};

test('uses the deprecated query parameter, strips it and warns once', () => {
  const { win, replaced } = fakeWindow(
    '/enroll?step=4&accessToken=legacy&forceTPAStreamSdkEnd=1#/home'
  );

  const { result: params, warnings } = captureWarnings(() =>
    consumeRedirectParams(win)
  );

  assert.equal(params.accessToken, 'legacy');
  assert.equal(params.shouldForceEnd, true);
  assert.deepEqual(replaced, ['/enroll?step=4#/home']);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0] ?? '', /deprecated/);
  assert.match(warnings[0] ?? '', /future version/);
  assert.match(warnings[0] ?? '', /#accessToken=/);
  assert.match(warnings[0] ?? '', /docs\/migration-0\.8-to-0\.9\.md/);
});

test('reads the query token as 0.8.8 did: decoded, first copy, all copies stripped', () => {
  const cases: Array<[string, string, string]> = [
    ['/p?accessToken=a%2Bb%3D', 'a+b=', '/p'],
    ['/p?accessToken=one&x=1&accessToken=two', 'one', '/p?x=1'],
    ['/p?x=a%20b&accessToken=t#tab=2', 't', '/p?x=a+b#tab=2']
  ];
  for (const [url, token, expected] of cases) {
    const { win, replaced } = fakeWindow(url);
    const { result: params, warnings } = captureWarnings(() =>
      consumeRedirectParams(win)
    );
    assert.equal(params.accessToken, token, url);
    assert.deepEqual(replaced, [expected], url);
    assert.equal(warnings.length, 1, url);
  }
});

test('an empty query value is stripped and not used', () => {
  const { win, replaced } = fakeWindow('/p?accessToken=&x=1');

  const { result: params } = captureWarnings(() => consumeRedirectParams(win));

  assert.equal(params.accessToken, null);
  assert.deepEqual(replaced, ['/p?x=1']);
});

test('uses the fragment over the query and strips both copies', () => {
  const { win, replaced } = fakeWindow('/p?accessToken=old#accessToken=new');

  const { result: params, warnings } = captureWarnings(() =>
    consumeRedirectParams(win)
  );

  assert.equal(params.accessToken, 'new');
  assert.deepEqual(replaced, ['/p']);
  assert.equal(warnings.length, 1);
});

test('falls back to the query when the fragment token is empty', () => {
  const { win, replaced } = fakeWindow('/p?accessToken=q#accessToken=');

  const { result: params } = captureWarnings(() => consumeRedirectParams(win));

  assert.equal(params.accessToken, 'q');
  assert.deepEqual(replaced, ['/p']);
});

test('does not warn when the token is only in the fragment', () => {
  const { win } = fakeWindow('/p#accessToken=t');

  const { warnings } = captureWarnings(() => consumeRedirectParams(win));

  assert.deepEqual(warnings, []);
});

test('leaves a URL without redirect parameters alone', () => {
  const { win, replaced } = fakeWindow('/p?step=1#tab=2');

  const params = consumeRedirectParams(win);

  assert.equal(params.accessToken, null);
  assert.equal(params.shouldForceEnd, false);
  assert.deepEqual(replaced, []);
});
