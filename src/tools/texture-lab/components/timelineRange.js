export const MIN_TRIM_SPAN = 0.2;

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
const minSpanFor = duration => Math.min(MIN_TRIM_SPAN, Math.max(0, duration));

export function moveTrimStart(value, range, duration) {
  const span = minSpanFor(duration);
  const end = clamp(range[1], span, duration);
  return [clamp(value, 0, end - span), end];
}

export function moveTrimEnd(value, range, duration) {
  const span = minSpanFor(duration);
  const start = clamp(range[0], 0, duration - span);
  return [start, clamp(value, start + span, duration)];
}
