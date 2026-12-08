/* eslint-env node */
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import test from 'node:test';
import { executeAbortableConversion } from './conversionRun.js';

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

test('does not create or execute a conversion when already aborted', async () => {
  const signal = fakeSignal();
  signal.abort();
  let created = false;

  await assert.rejects(
    executeAbortableConversion(
      async () => {
        created = true;
        return { cancel() {}, execute() {} };
      },
      { signal }
    ),
    error => error.name === 'AbortError'
  );
  assert.equal(created, false);
  assert.equal(signal.listeners.size, 0);
});

test('cancels a conversion created after abort during asynchronous setup', async () => {
  const signal = fakeSignal();
  let resolveConversion;
  let cancelled = 0;
  let executed = 0;
  const pending = executeAbortableConversion(() => new Promise(resolve => (resolveConversion = resolve)), { signal });

  signal.abort();
  resolveConversion({
    async cancel() {
      cancelled += 1;
    },
    async execute() {
      executed += 1;
    }
  });

  await assert.rejects(pending, error => error.name === 'AbortError');
  assert.equal(cancelled, 1);
  assert.equal(executed, 0);
  assert.equal(signal.listeners.size, 0);
});

test('normalizes execution cancellation and always removes the abort listener', async () => {
  const signal = fakeSignal();
  let rejectExecution;
  let cancelled = 0;
  const pending = executeAbortableConversion(
    async () => ({
      execute: () => new Promise((_, reject) => (rejectExecution = reject)),
      async cancel() {
        cancelled += 1;
        rejectExecution(new Error('ConversionCanceledError'));
      }
    }),
    { signal }
  );

  await setImmediate();
  signal.abort();
  await assert.rejects(pending, error => error.name === 'AbortError');
  assert.equal(cancelled, 1);
  assert.equal(signal.listeners.size, 0);
});

test('cancels a conversion when validation fails before execution', async () => {
  const signal = fakeSignal();
  let cancelled = 0;
  await assert.rejects(
    executeAbortableConversion(
      async () => ({
        async cancel() {
          cancelled += 1;
        },
        async execute() {
          throw new Error('must not execute');
        }
      }),
      {
        signal,
        onReady: () => {
          throw new Error('invalid conversion');
        }
      }
    ),
    /invalid conversion/
  );
  assert.equal(cancelled, 1);
  assert.equal(signal.listeners.size, 0);
});

test('does not cancel a successfully completed conversion', async () => {
  const signal = fakeSignal();
  let cancelled = 0;
  let executed = 0;

  await executeAbortableConversion(
    async () => ({
      async execute() {
        executed += 1;
      },
      async cancel() {
        cancelled += 1;
      }
    }),
    { signal }
  );
  assert.equal(executed, 1);
  assert.equal(cancelled, 0);
  assert.equal(signal.listeners.size, 0);
});
