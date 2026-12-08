import assert from 'node:assert/strict';
import test from 'node:test';
import { videoSupport } from './videoSupport.js';

test('video export support is unavailable without WebCodecs', async t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'VideoEncoder');
  Object.defineProperty(globalThis, 'VideoEncoder', { configurable: true, value: undefined });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'VideoEncoder', original);
    else delete globalThis.VideoEncoder;
  });

  assert.deepEqual(await videoSupport(), { mp4: false, webm: false });
});
