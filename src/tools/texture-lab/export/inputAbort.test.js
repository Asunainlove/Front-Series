/* eslint-env node */
import assert from 'node:assert/strict';
import test from 'node:test';
import { bindAbortToInput } from './inputAbort.js';

function fakeSignal() {
  const listeners = new Set();
  return {
    aborted: false,
    listeners,
    addEventListener(type, listener) {
      if (type === 'abort') listeners.add(listener);
    },
    removeEventListener(type, listener) {
      if (type === 'abort') listeners.delete(listener);
    },
    abort() {
      this.aborted = true;
      for (const listener of [...listeners]) listener();
    }
  };
}

test('abort disposes a live media input and detaching removes the listener', () => {
  const signal = fakeSignal();
  let disposed = 0;
  const detach = bindAbortToInput({ dispose: () => (disposed += 1) }, signal);

  signal.abort();
  detach();
  assert.equal(disposed, 1);
  assert.equal(signal.listeners.size, 0);
});

test('already-aborted signals dispose the input without registering a listener', () => {
  const signal = fakeSignal();
  signal.abort();
  let disposed = 0;

  bindAbortToInput({ dispose: () => (disposed += 1) }, signal);
  assert.equal(disposed, 1);
  assert.equal(signal.listeners.size, 0);
});
