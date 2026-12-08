import assert from 'node:assert/strict';
import test from 'node:test';
import { createCanvasRecording } from './recording.js';

function setup({ supported = ['video/webm;codecs=vp9'], startError = null, captureError = null } = {}) {
  const tracks = [
    {
      stopped: 0,
      stop() {
        this.stopped += 1;
      }
    }
  ];
  const stream = { getTracks: () => tracks };
  const calls = { capture: [], options: null, interval: null, stop: 0 };
  class FakeRecorder {
    static isTypeSupported(type) {
      return supported.includes(type);
    }

    constructor(receivedStream, options) {
      assert.equal(receivedStream, stream);
      calls.options = options;
      this.mimeType = options.mimeType || 'video/webm';
      this.state = 'inactive';
    }

    start(interval) {
      calls.interval = interval;
      if (startError) throw startError;
      this.state = 'recording';
    }

    stop() {
      calls.stop += 1;
      this.state = 'inactive';
      this.onstop?.();
    }
  }

  const canvas = {
    captureStream(fps) {
      calls.capture.push(fps);
      if (captureError) throw captureError;
      return stream;
    }
  };
  return { canvas, tracks, calls, Recorder: FakeRecorder };
}

test('starts canvas recording with the first supported format and releases tracks on stop', () => {
  const env = setup({ supported: ['video/webm'] });
  const chunks = [];
  const saved = [];
  const errors = [];
  const recording = createCanvasRecording(env.canvas, {
    Recorder: env.Recorder,
    onData: chunk => chunks.push(chunk),
    onStop: result => saved.push(result),
    onError: error => errors.push(error)
  });

  assert.deepEqual(env.calls.capture, [30]);
  assert.equal(env.calls.interval, 250);
  assert.equal(env.calls.options.mimeType, 'video/webm');
  recording.recorder.ondataavailable({ data: { size: 12 } });
  recording.stop();

  assert.equal(chunks.length, 1);
  assert.deepEqual(saved, [{ mimeType: 'video/webm' }]);
  assert.equal(errors.length, 0);
  assert.equal(env.calls.stop, 1);
  assert.equal(env.tracks[0].stopped, 1);
});

test('uses browser-default recording format when none of the preferred MIME types is supported', () => {
  const env = setup({ supported: [] });
  const recording = createCanvasRecording(env.canvas, { Recorder: env.Recorder });
  assert.deepEqual(env.calls.options, { videoBitsPerSecond: 12e6 });
  recording.dispose();
  assert.equal(env.tracks[0].stopped, 1);
});

test('recording errors release tracks and suppress saving the failed recording', () => {
  const env = setup();
  const errors = [];
  const saved = [];
  const recording = createCanvasRecording(env.canvas, {
    Recorder: env.Recorder,
    onError: error => errors.push(error),
    onStop: result => saved.push(result)
  });

  const problem = new Error('encoder failed');
  recording.recorder.onerror({ error: problem });
  recording.recorder.onstop();

  assert.deepEqual(errors, [problem]);
  assert.deepEqual(saved, []);
  assert.equal(env.tracks[0].stopped, 1);
});

test('disposing during component teardown stops tracks without delivering a completed file', () => {
  const env = setup();
  const saved = [];
  const recording = createCanvasRecording(env.canvas, {
    Recorder: env.Recorder,
    onStop: result => saved.push(result)
  });

  recording.dispose();

  assert.equal(env.calls.stop, 1);
  assert.equal(env.tracks[0].stopped, 1);
  assert.deepEqual(saved, []);
});

test('releases a capture stream if MediaRecorder startup fails', () => {
  const env = setup({ startError: new Error('start failed') });
  assert.throws(() => createCanvasRecording(env.canvas, { Recorder: env.Recorder }), /start failed/);
  assert.equal(env.tracks[0].stopped, 1);
});

test('reports unsupported recording and releases a partially acquired capture stream', () => {
  const env = setup({ captureError: new Error('capture failed') });
  assert.throws(() => createCanvasRecording(env.canvas, { Recorder: env.Recorder }), /capture failed/);
  assert.equal(env.tracks[0].stopped, 0, 'no stream tracks exist when captureStream itself fails');
  assert.throws(() => createCanvasRecording({}, { Recorder: env.Recorder }), /not available/);
});
