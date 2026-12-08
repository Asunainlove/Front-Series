import assert from 'node:assert/strict';
import test from 'node:test';
import { encodeBase64Url } from './base64Url.js';
import { parseStylePayload } from './stylePayload.js';

test('parses JSON before looking for share-link parameters in string values', () => {
  const value = { version: 2, layers: [{ type: 'ascii', params: { text: 'style=custom look=letters' } }] };
  assert.deepEqual(parseStylePayload(JSON.stringify(value)), value);
});

test('parses style and look share-link parameters', () => {
  const payload = { v: 2, layers: [{ type: 'ascii', params: { text: 'letters=+=style' } }] };
  const encoded = encodeBase64Url(JSON.stringify(payload));

  assert.deepEqual(parseStylePayload(`https://example.test/tools/texture-lab#style=${encoded}`), payload);
  assert.deepEqual(parseStylePayload(`?look=${encoded}`), payload);
});

test('returns null for malformed JSON and malformed share links', () => {
  assert.equal(parseStylePayload('{broken style=not-json'), null);
  assert.equal(parseStylePayload('https://example.test/#style=not-json'), null);
  assert.equal(parseStylePayload('no style payload'), null);
});
