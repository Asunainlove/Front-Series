import test from 'node:test';
import assert from 'node:assert/strict';

test('falls back to main-thread highlighting when posting to the worker throws', async () => {
  const originalWorker = globalThis.Worker;
  const workers = [];
  globalThis.Worker = class {
    constructor() {
      workers.push(this);
    }

    postMessage() {
      throw new Error('Simulated worker transport failure');
    }

    terminate() {
      this.terminated = true;
    }
  };

  try {
    const { highlightCode } = await import(`./shiki.js?post-message-failure=${Date.now()}`);
    const html = await highlightCode('const answer = 42;', 'js');
    assert.match(html, /answer/);
    assert.equal(workers.length, 1);
    assert.equal(workers[0].terminated, true);

    const nextHtml = await highlightCode('const recovered = true;', 'js');
    assert.match(nextHtml, /recovered/);
    assert.equal(workers.length, 1, 'the failed worker should not be recreated');
  } finally {
    if (originalWorker === undefined) delete globalThis.Worker;
    else globalThis.Worker = originalWorker;
  }
});
