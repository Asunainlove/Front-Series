/* eslint-env node */
import assert from 'node:assert/strict';
import test from 'node:test';
import { releaseMedia, startCamera } from './media.js';

function makeCameraEnvironment(t, { width = 640, height = 480, play, onPlay, getUserMedia } = {}) {
  const tracks = [
    {
      stopped: 0,
      stop() {
        this.stopped += 1;
      }
    }
  ];
  const stream = { getTracks: () => tracks };
  const listeners = new Map();
  const video = {
    videoWidth: width,
    videoHeight: height,
    srcObject: null,
    paused: true,
    addEventListener(type, listener, options = {}) {
      const entries = listeners.get(type) || [];
      entries.push({ listener, once: options.once });
      listeners.set(type, entries);
    },
    removeEventListener(type, listener) {
      listeners.set(
        type,
        (listeners.get(type) || []).filter(entry => entry.listener !== listener)
      );
    },
    emit(type) {
      const entries = [...(listeners.get(type) || [])];
      for (const entry of entries) {
        entry.listener({ type, target: video });
        if (entry.once) this.removeEventListener(type, entry.listener);
      }
    },
    async play() {
      this.paused = false;
      onPlay?.(this);
      if (play) return play(this);
    },
    pause() {
      this.paused = true;
    }
  };
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { mediaDevices: { getUserMedia: getUserMedia || (async () => stream) } }
  });
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { createElement: () => video }
  });
  t.after(() => {
    if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
    else delete globalThis.navigator;
    if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
    else delete globalThis.document;
  });
  return { stream, tracks, video };
}

test('camera metadata arriving after play resolves completes startup', async t => {
  const { tracks, video } = makeCameraEnvironment(t, {
    width: 0,
    height: 0,
    onPlay(element) {
      setTimeout(() => {
        element.emit('loadedmetadata');
        element.videoWidth = 1280;
        element.videoHeight = 720;
        element.emit('resize');
      }, 0);
    }
  });

  const media = await startCamera();
  assert.deepEqual([media.width, media.height], [1280, 720]);
  assert.equal(media.element, video);
  assert.equal(tracks[0].stopped, 0);

  releaseMedia(media);
  assert.equal(tracks[0].stopped, 1);
  assert.equal(video.srcObject, null);
  assert.equal(video.paused, true);
});

test('camera startup failure stops acquired tracks and detaches the video element', async t => {
  const { tracks, video } = makeCameraEnvironment(t, {
    play: async () => {
      throw new Error('playback failed');
    }
  });

  await assert.rejects(startCamera(), /playback failed/);
  assert.equal(tracks[0].stopped, 1);
  assert.equal(video.srcObject, null);
  assert.equal(video.paused, true);
});

test('camera stream read errors reject startup and release the stream', async t => {
  const { tracks, video } = makeCameraEnvironment(t, {
    width: 0,
    height: 0,
    onPlay(element) {
      setTimeout(() => element.emit('error'), 0);
    }
  });

  await assert.rejects(startCamera(), /camera stream could not be read/i);
  assert.equal(tracks[0].stopped, 1);
  assert.equal(video.srcObject, null);
  assert.equal(video.paused, true);
});

test('a camera request cancelled before permission resolves releases the late stream', async t => {
  let resolveStream;
  const { stream, tracks, video } = makeCameraEnvironment(t, {
    getUserMedia: () => new Promise(resolve => (resolveStream = resolve))
  });
  const controller = new AbortController();
  const pending = startCamera({ signal: controller.signal });
  controller.abort();
  resolveStream(stream);

  await assert.rejects(pending, error => error.name === 'AbortError');
  assert.equal(tracks[0].stopped, 1);
  assert.equal(video.srcObject, null);
  assert.equal(video.paused, true);
});

test('cancelling while waiting for camera metadata releases the stream', async t => {
  const controller = new AbortController();
  const { tracks, video } = makeCameraEnvironment(t, {
    width: 0,
    height: 0,
    onPlay() {
      controller.abort();
    }
  });

  await assert.rejects(startCamera({ signal: controller.signal }), error => error.name === 'AbortError');
  assert.equal(tracks[0].stopped, 1);
  assert.equal(video.srcObject, null);
  assert.equal(video.paused, true);
});

test('cancelling camera startup while video playback is pending releases acquired tracks', async t => {
  const controller = new AbortController();
  const { tracks, video } = makeCameraEnvironment(t, {
    play: () => new Promise(() => {}),
    onPlay() {
      controller.abort();
    }
  });

  await assert.rejects(startCamera({ signal: controller.signal }), error => error.name === 'AbortError');
  assert.equal(tracks[0].stopped, 1);
  assert.equal(video.srcObject, null);
  assert.equal(video.paused, true);
});
