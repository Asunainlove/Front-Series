import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeBase64Url, encodeBase64Url } from './base64Url.js';

test('base64url encoding round-trips Unicode and omits URL-unsafe characters', () => {
  const text = JSON.stringify({ name: '纹理实验 🪄', layers: ['纸张', 'blue/green + white'] });
  const encoded = encodeBase64Url(text);

  assert.match(encoded, /^[\w-]*$/);
  assert.equal(decodeBase64Url(encoded), text);
});

test('base64url encoding handles payloads larger than a single safe call-argument chunk', () => {
  const text = '纹理🪄'.repeat(70_000);
  const encoded = encodeBase64Url(text);

  assert.ok(encoded.length > 65_536);
  assert.equal(decodeBase64Url(encoded), text);
});

test('empty base64url payload round-trips', () => {
  assert.equal(encodeBase64Url(''), '');
  assert.equal(decodeBase64Url(''), '');
});
