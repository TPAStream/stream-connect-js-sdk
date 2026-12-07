// Smoke test for the BUILT bundles. Run after `npm run build`:
//
//   node --test scripts/smoke/bundle-smoke.test.mjs
//
// The unit tests cover source; this proves the files npm actually
// publishes load, carry the right version, are listed in the package
// tarball, and render the first screen in a real browser.
//
// The browser check needs Playwright's Chromium. When it is missing the
// check is skipped locally; set SMOKE_REQUIRE_BROWSER=1 (CI does) to
// make a missing browser a failure instead.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(import.meta.url);
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const BUNDLES = ['sdk.js', 'sdk-headless.js'];

for (const file of BUNDLES) {
  assert.ok(
    fs.existsSync(path.join(ROOT, file)),
    `${file} is missing. Run "npm run build" first.`
  );
}

describe('built bundles', () => {
  for (const file of BUNDLES) {
    it(`${file} exports StreamConnect as a function`, () => {
      const mod = require(path.join(ROOT, file));
      assert.equal(typeof mod.default, 'function');
    });

    it(`${file} contains version ${pkg.version}`, () => {
      const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
      assert.ok(
        src.includes(pkg.version),
        `${file} does not contain "${pkg.version}" (version in package.json)`
      );
    });
  }

  it('package.json exports point at the bundles', () => {
    assert.equal(pkg.exports['.'].default, './sdk.js');
    assert.equal(pkg.exports['./headless'].default, './sdk-headless.js');
  });

  it('npm pack would publish both bundles', () => {
    // --ignore-scripts: the prepack build already ran, and its webpack
    // output on stdout would corrupt the JSON.
    const args = ['pack', '--dry-run', '--json', '--ignore-scripts'];
    const out = execFileSync('npm', args, {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    });
    const files = JSON.parse(out)[0].files.map((f) => f.path);
    for (const file of BUNDLES) {
      assert.ok(files.includes(file), `${file} is not in the npm tarball`);
    }
  });
});

describe('widget in a real browser (demo mode)', () => {
  let browser;
  let server;
  let base;
  let skipReason = null;

  before(async () => {
    try {
      const { chromium } = await import('@playwright/test');
      browser = await chromium.launch();
    } catch (err) {
      if (process.env.SMOKE_REQUIRE_BROWSER === '1') throw err;
      skipReason = `no Chromium available: ${String(err.message).split('\n')[0]}`;
      return;
    }
    // Same shim as scripts/screenshots/capture.mjs: the bundle is
    // CommonJS, so give it module/exports and read StreamConnect off them.
    const page = (bundle, init) => `<!doctype html><html><head><meta charset="utf-8">
<script>window.module = { exports: {} }; window.exports = window.module.exports;</script>
<script src="/${bundle}"></script>
<script>
  window.StreamConnect = window.module.exports.default || window.module.exports;
  delete window.module; delete window.exports;
</script></head><body><div id="sdk-hook"></div>
<script>window.StreamConnect(Object.assign({ el: '#sdk-hook',
  donePostCredentials: (d) => { window.__posted = d.params; } }, ${JSON.stringify(init)}));</script>
</body></html>`;
    server = http.createServer((req, res) => {
      const url = new URL(req.url, 'http://localhost');
      const name = url.pathname.slice(1);
      if (BUNDLES.includes(name)) {
        res.writeHead(200, { 'Content-Type': 'application/javascript' });
        return res.end(fs.readFileSync(path.join(ROOT, name)));
      }
      if (name === 'styled' || name === 'headless') {
        const init = { isDemo: true };
        if (url.searchParams.has('blogs')) init.includePayerBlogs = true;
        if (url.searchParams.has('initToken')) {
          init.connectAccessToken = 'init.token';
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(
          page(name === 'styled' ? 'sdk.js' : 'sdk-headless.js', init)
        );
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await browser?.close();
    await new Promise((r) => (server ? server.close(r) : r()));
  });

  for (const [route, bundle] of [
    ['styled', 'sdk.js'],
    ['headless', 'sdk-headless.js']
  ]) {
    it(`${bundle} renders the carrier picker with no page errors`, async (t) => {
      if (skipReason) return t.skip(skipReason);
      const ctxPage = await browser.newPage();
      const errors = [];
      ctxPage.on('pageerror', (e) => errors.push(e.message));
      await ctxPage.goto(`${base}/${route}`, { waitUntil: 'load' });
      await ctxPage.waitForSelector('#choose-payer', { timeout: 15000 });
      await ctxPage.close();
      assert.deepEqual(errors, []);
    });
  }

  // Carrier help articles and the Terms of Use, with every sdk-api
  // response stubbed. The init response has one carrier, so the SDK
  // goes straight to that carrier's credentials form.
  const PAYER = {
    id: 1,
    payer_id: 1,
    name: 'Smoke Carrier',
    logo_url: '',
    payer_group_id: null,
    redirect_vendor_name: null,
    has_security_questions: false,
    website_home_url_netloc: 'carrier.invalid',
    register_url: 'https://carrier.invalid/register',
    supports_interoperability_apis: false,
    onboard_form: {
      schema: {
        properties: {
          username: { type: 'string', title: 'Username', required: true },
          password: {
            type: 'string',
            title: 'Password',
            required: true,
            form: { type: 'password' }
          }
        }
      }
    },
    onboard_ui_schema: { 'ui:order': ['username', 'password', '*'] }
  };
  const INIT = {
    user: {
      id: 1,
      email: 'smoke@example.invalid',
      first_name: 'Smoke',
      last_name: 'Test',
      policy_holders: []
    },
    payers: [PAYER],
    employer: {
      id: 1,
      employer_id: 1,
      name: 'Smoke Employer',
      payers: [PAYER],
      show_all_payers_in_easy_enroll: false
    },
    tenant: { id: 1, name: 'Smoke Tenant', terms_of_use: '' }
  };
  const PLANTED = '<img src="x" onerror="window.__planted = true">';

  const openTerms = async (stubs) => {
    const ctxPage = await browser.newPage();
    const errors = [];
    ctxPage.on('pageerror', (e) => errors.push(e.message));
    await ctxPage.route('**/sdk-api/**', (route) => {
      const { pathname } = new URL(route.request().url());
      const json = (data) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ data })
        });
      if (pathname.endsWith('/tpastream_sdk')) return json(INIT);
      if (pathname.endsWith('/terms_of_service')) return json(stubs.terms);
      if (pathname.includes('/payer/')) {
        return json({ ...PAYER, blogs: stubs.blogs });
      }
      return route.fulfill({ status: 404, body: '{}' });
    });
    return { ctxPage, errors };
  };

  const showTerms = async (ctxPage, route) => {
    await ctxPage.goto(`${base}/${route}?blogs=1`, { waitUntil: 'load' });
    await ctxPage.waitForSelector('#easy-enroll-form-page', {
      timeout: 15000
    });
    await ctxPage.getByRole('button', { name: 'View Terms of Use' }).click();
    await ctxPage.waitForSelector('[role="dialog"] .tpa-prose', {
      timeout: 15000
    });
  };

  // `.tpa-prose` holds the article (on the form) and the terms (in the
  // dialog); the carrier logo sits outside it.
  const proseState = (ctxPage) =>
    ctxPage.evaluate(() => {
      const blocks = [...document.querySelectorAll('.tpa-prose')];
      const dialog = document.querySelector('[role="dialog"] .tpa-prose');
      const article = blocks.find((b) => !b.closest('[role="dialog"]'));
      return {
        count: blocks.length,
        articleHtml: article?.innerHTML ?? null,
        articleText: article?.innerText ?? null,
        termsHtml: dialog?.innerHTML ?? null,
        termsText: dialog?.innerText ?? null,
        // Elements other than the line breaks.
        markup: blocks.reduce(
          (n, b) => n + b.querySelectorAll(':not(br)').length,
          0
        ),
        imgs: blocks.reduce((n, b) => n + b.querySelectorAll('img').length, 0),
        planted: window.__planted === true
      };
    });

  for (const [route, bundle] of [
    ['styled', 'sdk.js'],
    ['headless', 'sdk-headless.js']
  ]) {
    it(`${bundle} renders the server-sanitized article and terms as HTML`, async (t) => {
      if (skipReason) return t.skip(skipReason);
      const { ctxPage, errors } = await openTerms({
        blogs: [
          {
            id: 7,
            title: 'Note',
            article: '**Raw markdown**',
            article_html:
              '<p><strong>Server article</strong> <a href="https://carrier.invalid" rel="noopener noreferrer">link</a></p>'
          }
        ],
        terms: {
          html_string: `<p>Old terms</p>${PLANTED}`,
          text: 'Plain terms',
          sanitized_html: '<h2>Server terms</h2><p>Body</p>'
        }
      });
      await showTerms(ctxPage, route);
      const state = await proseState(ctxPage);
      await ctxPage.close();
      assert.deepEqual(errors, []);
      assert.equal(state.count, 2);
      assert.match(state.articleHtml, /<strong>Server article<\/strong>/);
      assert.match(state.articleHtml, /rel="noopener noreferrer"/);
      assert.equal(state.termsHtml, '<h2>Server terms</h2><p>Body</p>');
      assert.equal(state.imgs, 0);
      assert.equal(state.planted, false);
    });

    it(`${bundle} shows the article and terms as plain text without the server-sanitized fields`, async (t) => {
      if (skipReason) return t.skip(skipReason);
      const { ctxPage, errors } = await openTerms({
        blogs: [{ id: 7, title: 'Note', article: `**Bold**\n${PLANTED}` }],
        terms: {
          html_string: `<p>Old terms</p>${PLANTED}`,
          text: 'Line one\nLine two'
        }
      });
      await showTerms(ctxPage, route);
      // Let a planted onerror handler run if the markup had reached
      // the DOM.
      await ctxPage.waitForTimeout(300);
      const state = await proseState(ctxPage);
      await ctxPage.close();
      assert.deepEqual(errors, []);
      assert.equal(state.count, 2);
      assert.equal(state.articleText, `**Bold**\n${PLANTED}`);
      assert.equal(state.termsText, 'Line one\nLine two');
      assert.equal(state.termsHtml, 'Line one<br>Line two');
      assert.equal(state.markup, 0);
      assert.equal(state.imgs, 0);
      assert.equal(state.planted, false);
    });
  }

  it('sdk.js credentials form checks on submit and submits the values', async (t) => {
    if (skipReason) return t.skip(skipReason);
    const p = await browser.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(`${base}/styled`, { waitUntil: 'load' });
    await p.locator('#payer-images').locator('img, button').first().click();
    const form = p.locator('#easy-enroll-form');
    await form.waitFor({ timeout: 15000 });
    await form.locator('button[type="submit"]').click();
    await form
      .getByText('You must agree to the terms and services.')
      .waitFor({ timeout: 5000 });
    const typed = form.locator('input:not([type="checkbox"])');
    const names = [];
    for (const input of await typed.all()) {
      const name = await input.getAttribute('name');
      names.push(name);
      await input.fill(`smoke-${name}`);
    }
    for (const box of await form.locator('input[type="checkbox"]').all()) {
      await box.check();
    }
    await form.locator('button[type="submit"]').click();
    await p.waitForFunction(() => window.__posted, null, { timeout: 5000 });
    const params = await p.evaluate(() => window.__posted);
    await p.close();
    assert.deepEqual(errors, []);
    assert.ok(names.length > 0, 'the carrier form rendered no typed inputs');
    for (const name of names) assert.equal(params[name], `smoke-${name}`);
    assert.equal(params.accept, true);
    assert.deepEqual(params.tenants_accept, [true]);
  });

  // A connect access token on the page address. The query form is
  // deprecated but must keep working for pages written for 0.8.x: it
  // beats the init option, as in 0.8.8, and the fragment beats it.
  const loadWithToken = async (address) => {
    const ctxPage = await browser.newPage();
    const errors = [];
    const warnings = [];
    const sentTokens = [];
    ctxPage.on('pageerror', (e) => errors.push(e.message));
    ctxPage.on('console', (msg) => {
      if (msg.type() === 'warning') warnings.push(msg.text());
    });
    await ctxPage.route('**/sdk-api/**', (route) => {
      const request = route.request();
      sentTokens.push(request.headers()['x-connect-access-token'] ?? null);
      if (new URL(request.url()).pathname.endsWith('/tpastream_sdk')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ data: INIT })
        });
      }
      return route.fulfill({ status: 404, body: '{}' });
    });
    const firstRequest = ctxPage.waitForRequest(
      (request) => request.url().includes('/sdk-api/'),
      { timeout: 15000 }
    );
    await ctxPage.goto(`${base}${address}`, { waitUntil: 'load' });
    await firstRequest;
    // Let the requests that follow the first one go out too.
    await ctxPage.waitForTimeout(500);
    const location = await ctxPage.evaluate(
      () => window.location.pathname + window.location.search + window.location.hash
    );
    await ctxPage.close();
    return { errors, warnings, sentTokens, location };
  };

  for (const [name, address, token, expected, warned] of [
    [
      'the deprecated query form beats the init option',
      '/styled?initToken=1&accessToken=query.token&keep=a%20b#tab=2',
      'query.token',
      '/styled?initToken=1&keep=a+b#tab=2',
      1
    ],
    [
      'the fragment beats the query form',
      '/styled?initToken=1&accessToken=query.token#accessToken=fragment.token',
      'fragment.token',
      '/styled?initToken=1',
      1
    ],
    [
      'the fragment alone is used without a warning',
      '/styled?initToken=1#x=1&accessToken=fragment.token',
      'fragment.token',
      '/styled?initToken=1#x=1',
      0
    ],
    [
      'the init option is used when the address has no token',
      '/styled?initToken=1',
      'init.token',
      '/styled?initToken=1',
      0
    ]
  ]) {
    it(`sdk.js access token: ${name}`, async (t) => {
      if (skipReason) return t.skip(skipReason);
      const state = await loadWithToken(address);
      assert.deepEqual(state.errors, []);
      assert.ok(state.sentTokens.length > 0, 'the SDK sent no request');
      for (const sent of state.sentTokens) assert.equal(sent, token);
      assert.equal(state.location, expected);
      const deprecations = state.warnings.filter((w) =>
        w.includes('"?accessToken=" query-string form')
      );
      assert.equal(deprecations.length, warned);
      for (const warning of deprecations) {
        assert.match(warning, /deprecated/);
        assert.match(warning, /migration-0\.8-to-0\.9\.md/);
      }
    });
  }
});
