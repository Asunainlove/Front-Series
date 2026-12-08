/* eslint-env node */
import assert from 'node:assert/strict';
import test from 'node:test';
import { openVideo } from './player.js';

function installVideoEnvironment(t, { duration = 4, frameCallbackError = false, decoder } = {}) {
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalDecoder = Object.getOwnPropertyDescriptor(globalThis, 'VideoDecoder');
  const created = [];

  class FakeVideo {
    constructor() {
      this.duration = duration;
      this.videoWidth = 640;
      this.videoHeight = 360;
      this.currentTime = 0;
      this.paused = true;
      this.listeners = new Map();
      this.frameRequests = 0;
      this.cancelledFrames = [];
      this.frameCallbackError = frameCallbackError;
    }

    addEventListener(type, listener) {
      const listeners = this.listeners.get(type) || new Set();
      listeners.add(listener);
      this.listeners.set(type, listeners);
    }

    removeEventListener(type, listener) {
      this.listeners.get(type)?.delete(listener);
    }

    dispatch(type) {
      const event = { type, target: this };
      for (const listener of [...(this.listeners.get(type) || [])]) listener(event);
      this[`on${type}`]?.(event);
    }

    set src(value) {
      this.source = value;
      queueMicrotask(() => this.dispatch('loadeddata'));
    }

    get src() {
      return this.source;
    }

    requestVideoFrameCallback(callback) {
      if (this.frameCallbackError) throw new Error('frame callback registration failed');
      this.frameRequests += 1;
      this.frameCallback = callback;
      return this.frameRequests;
    }

    cancelVideoFrameCallback(id) {
      this.cancelledFrames.push(id);
    }

    play() {
      this.paused = false;
      return Promise.resolve();
    }

    pause() {
      this.paused = true;
    }

    removeAttribute(name) {
      if (name === 'src') this.source = '';
    }

    load() {}
  }

  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      createElement: name => {
        assert.equal(name, 'video');
        const video = new FakeVideo();
        created.push(video);
        return video;
      }
    }
  });
  Object.defineProperty(globalThis, 'VideoDecoder', { configurable: true, value: decoder });
  t.after(() => {
    if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
    else delete globalThis.document;
    if (originalDecoder) Object.defineProperty(globalThis, 'VideoDecoder', originalDecoder);
    else delete globalThis.VideoDecoder;
  });

  return { created };
}

test('curated samples prefer native playback even when WebCodecs is available', async t => {
  const { created } = installVideoEnvironment(t, { decoder: class VideoDecoder {} });
  const player = await openVideo({ url: '/sample.mp4', preferNative: true });

  assert.equal(player.video, created[0]);
  assert.equal(player.duration, 4);
  player.dispose();
});

test('fallback video loader removes pending handlers after opening and ignores duplicate loadeddata', async t => {
  const { created } = installVideoEnvironment(t);
  const player = await openVideo({ url: '/sample.mp4' });
  const video = created[0];

  assert.equal(player.video, video);
  assert.equal(video.frameRequests, 1);
  assert.equal(video.listeners.get('loadeddata')?.size || 0, 0);
  assert.equal(video.listeners.get('error')?.size || 0, 0);

  video.dispatch('loadeddata');

  assert.equal(video.frameRequests, 1, 'a duplicate loadeddata event must not create another player');
  assert.equal(video.listeners.get('ended')?.size || 0, 1);
  assert.equal(video.listeners.get('seeked')?.size || 0, 1);
  player.dispose();
});

test('fallback video loader detaches a failed video source before rejecting', async t => {
  const { created } = installVideoEnvironment(t);
  const pending = openVideo({ url: '/broken.mp4' });
  const video = created[0];
  video.dispatch('error');

  await assert.rejects(pending, /This video could not be opened/);
  assert.equal(video.paused, true);
  assert.equal(video.src, '');
  assert.equal(video.listeners.get('loadeddata')?.size || 0, 0);
  assert.equal(video.listeners.get('error')?.size || 0, 0);
});

test('fallback video loader waits for finite duration and removes the duration listener', async t => {
  const { created } = installVideoEnvironment(t, { duration: Infinity });
  const pending = openVideo({ url: '/streamed.mp4' });
  const video = created[0];
  await new Promise(resolve => setImmediate(resolve));

  assert.equal(video.listeners.get('durationchange')?.size || 0, 1);
  video.duration = 6;
  video.dispatch('durationchange');
  const player = await pending;

  assert.equal(player.duration, 6);
  assert.equal(video.listeners.get('durationchange')?.size || 0, 0);
  player.dispose();
});

test('fallback video loader rejects empty media and releases the element', async t => {
  const { created } = installVideoEnvironment(t, { duration: 0 });
  const pending = openVideo({ url: '/empty.mp4' });
  const video = created[0];

  await assert.rejects(pending, /no readable duration/i);
  assert.equal(video.src, '');
  assert.equal(video.paused, true);
  assert.equal(video.frameRequests, 0);
});

test('fallback video loader releases the element if player setup fails', async t => {
  const { created } = installVideoEnvironment(t, { frameCallbackError: true });
  const pending = openVideo({ url: '/sample.mp4' });
  const video = created[0];

  await assert.rejects(pending, /frame callback registration failed/);
  assert.equal(video.src, '');
  assert.equal(video.paused, true);
});
