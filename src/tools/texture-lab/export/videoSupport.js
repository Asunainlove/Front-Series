export const VIDEO_EXPORT_CODECS = Object.freeze({
  mp4: Object.freeze(['avc', 'hevc', 'av1', 'vp9']),
  webm: Object.freeze(['vp9', 'av1', 'vp8'])
});

export const supportFromVideoCodecs = results => ({
  mp4: VIDEO_EXPORT_CODECS.mp4.some(codec => results[codec] === true),
  webm: VIDEO_EXPORT_CODECS.webm.some(codec => results[codec] === true)
});

let videoSupportPromise;

export function videoSupport() {
  if (typeof VideoEncoder === 'undefined') return Promise.resolve({ mp4: false, webm: false });
  videoSupportPromise ||= import('mediabunny')
    .then(({ canEncodeVideo }) => {
      const codecs = [...new Set([...VIDEO_EXPORT_CODECS.mp4, ...VIDEO_EXPORT_CODECS.webm])];
      return Promise.all(
        codecs.map(codec => canEncodeVideo(codec, { width: 1280, height: 720 }).catch(() => false))
      ).then(values =>
        supportFromVideoCodecs(Object.fromEntries(codecs.map((codec, index) => [codec, values[index]])))
      );
    })
    .catch(() => ({ mp4: false, webm: false }));
  return videoSupportPromise;
}
