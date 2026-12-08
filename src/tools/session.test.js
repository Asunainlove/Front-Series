/* eslint-env node */
import assert from 'node:assert/strict';
import test from 'node:test';
import { sessionId } from './session.js';

function installWindow(t, value) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'window', original);
    else delete globalThis.window;
  });
}

test('session ids remain isolated and stable when window storage is unavailable', () => {
  const first = sessionId();
  assert.match(first, /^ephemeral-/);
  assert.notEqual(first, 'none');
  assert.equal(sessionId(), first);
});

test('a blocked sessionStorage getter uses a stable in-memory session id', t => {
  const window = {};
  Object.defineProperty(window, 'sessionStorage', {
    get() {
      throw new Error('storage is blocked');
    }
  });
  installWindow(t, window);

  const first = sessionId();
  assert.match(first, /^ephemeral-/);
  assert.equal(sessionId(), first);
});

test('a readable sessionStorage persists its generated session id', t => {
  const values = new Map();
  installWindow(t, {
    sessionStorage: {
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value)
    }
  });

  const id = sessionId();
  assert.ok(id);
  assert.notEqual(id, 'none');
  assert.equal(values.get('rb-tools:session'), id);
  assert.equal(sessionId(), id);
});
