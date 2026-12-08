const MIME_TYPES = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm'];

const stopTracks = stream => {
  try {
    stream?.getTracks?.().forEach(track => {
      try {
        track.stop();
      } catch {
        // Keep releasing remaining tracks if a browser track has already failed.
      }
    });
  } catch {
    // Best effort for partially initialized capture streams.
  }
};

export function createCanvasRecording(canvas, { Recorder = globalThis.MediaRecorder, onData, onStop, onError } = {}) {
  if (typeof canvas?.captureStream !== 'function' || typeof Recorder !== 'function') {
    throw new Error('Recording is not available in this browser.');
  }

  let stream = null;
  let recorder = null;
  let disposed = false;
  let failed = false;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    stopTracks(stream);
  };

  try {
    stream = canvas.captureStream(30);
    const mimeType = MIME_TYPES.find(type => {
      try {
        return Recorder.isTypeSupported?.(type) === true;
      } catch {
        return false;
      }
    });
    const options = { videoBitsPerSecond: 12e6 };
    if (mimeType) options.mimeType = mimeType;
    recorder = new Recorder(stream, options);
    recorder.ondataavailable = event => {
      if (!disposed && !failed && event.data?.size) onData?.(event.data);
    };
    recorder.onerror = event => {
      failed = true;
      release();
      if (!disposed) onError?.(event?.error || new Error('Recording failed.'));
    };
    recorder.onstop = () => {
      release();
      if (!disposed && !failed) onStop?.({ mimeType: recorder.mimeType || mimeType || '' });
    };
    recorder.start(250);
  } catch (error) {
    disposed = true;
    if (recorder) {
      recorder.ondataavailable = null;
      recorder.onerror = null;
      recorder.onstop = null;
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        // Track shutdown below is the fallback if recorder startup was partial.
      }
    }
    release();
    throw error;
  }

  return {
    recorder,
    stop() {
      if (disposed) return;
      try {
        if (recorder.state === 'inactive') release();
        else recorder.stop();
      } catch (error) {
        failed = true;
        release();
        onError?.(error);
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      recorder.ondataavailable = null;
      recorder.onerror = null;
      recorder.onstop = null;
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        // Always stop the capture tracks even if MediaRecorder teardown throws.
      }
      release();
    }
  };
}
