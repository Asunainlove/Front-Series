let videoSupportPromise;

export function videoSupport() {
  if (typeof VideoEncoder === 'undefined') return Promise.resolve({ mp4: false, webm: false });
  videoSupportPromise ||= import('mediabunny')
    .then(({ canEncodeVideo }) => {
      const probe = codec => canEncodeVideo(codec, { width: 1280, height: 720 }).catch(() => false);
      return Promise.all([probe('avc'), probe('vp9')]).then(([avc, vp9]) => ({ mp4: avc, webm: vp9 }));
    })
    .catch(() => ({ mp4: false, webm: false }));
  return videoSupportPromise;
}
