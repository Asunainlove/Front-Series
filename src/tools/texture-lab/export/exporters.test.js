import assert from 'node:assert/strict';
import test from 'node:test';
import { supportFromVideoCodecs, videoSupport } from './videoSupport.js';

test('video export support is unavailable without WebCodecs', async t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'VideoEncoder');
  Object.defineProperty(globalThis, 'VideoEncoder', { configurable: true, value: undefined });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'VideoEncoder', original);
    else delete globalThis.VideoEncoder;
  });

  assert.deepEqual(await videoSupport(), { mp4: false, webm: false });
});

test('video format support follows every codec used by the export pipeline', () => {
  assert.deepEqual(supportFromVideoCodecs({ avc: false, hevc: true, av1: false, vp9: false, vp8: false }), {
    mp4: true,
    webm: false
  });
  assert.deepEqual(supportFromVideoCodecs({ avc: false, hevc: false, av1: false, vp9: false, vp8: true }), {
    mp4: false,
    webm: true
  });
  assert.deepEqual(supportFromVideoCodecs({ avc: false, hevc: false, av1: false, vp9: false, vp8: false }), {
    mp4: false,
    webm: false
  });
});
