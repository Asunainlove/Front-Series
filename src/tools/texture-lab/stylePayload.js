import { decodeBase64Url } from './base64Url.js';

export function parseStylePayload(text) {
  const value = String(text || '').trim();
  if (value.startsWith('{')) {
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  }

  const match = value.match(/(?:style|look)=([\w-]+)/);
  if (!match) return null;
  try {
    return JSON.parse(decodeBase64Url(match[1]));
  } catch {
    return null;
  }
}
