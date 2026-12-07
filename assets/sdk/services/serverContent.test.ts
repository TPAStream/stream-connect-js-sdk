import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chooseServerContent } from './serverContent.ts';

// Run with `npm run test:unit` (node --test).

test('uses the server-sanitized HTML when it is a non-empty string', () => {
  assert.deepEqual(chooseServerContent('<p>Hi</p>', 'Hi'), {
    kind: 'html',
    html: '<p>Hi</p>'
  });
});

test('falls back to plain text when the sanitized HTML is missing', () => {
  assert.deepEqual(chooseServerContent(undefined, '# Title\nBody'), {
    kind: 'text',
    text: '# Title\nBody'
  });
  assert.deepEqual(chooseServerContent(null, 'Body'), {
    kind: 'text',
    text: 'Body'
  });
});

test('falls back to plain text when the sanitized HTML is empty or blank', () => {
  assert.deepEqual(chooseServerContent('', 'Body'), {
    kind: 'text',
    text: 'Body'
  });
  assert.deepEqual(chooseServerContent('  \n ', 'Body'), {
    kind: 'text',
    text: 'Body'
  });
});

test('falls back to plain text when the sanitized HTML is not a string', () => {
  for (const value of [42, true, {}, ['<p>Hi</p>'], { html: '<p>Hi</p>' }]) {
    assert.deepEqual(chooseServerContent(value, 'Body'), {
      kind: 'text',
      text: 'Body'
    });
  }
});

test('the fallback text is empty when the plain text is not a string', () => {
  for (const value of [undefined, null, 7, { text: 'Body' }]) {
    assert.deepEqual(chooseServerContent(undefined, value), {
      kind: 'text',
      text: ''
    });
  }
});

test('the fallback keeps markup as text, never as HTML', () => {
  const content = chooseServerContent(
    undefined,
    '<img src=x onerror=alert(1)>'
  );
  assert.equal(content.kind, 'text');
});
