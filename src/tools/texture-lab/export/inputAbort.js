export function bindAbortToInput(input, signal) {
  if (!signal) return () => {};
  const dispose = () => input.dispose?.();
  if (signal.aborted) {
    dispose();
    return () => {};
  }
  signal.addEventListener('abort', dispose, { once: true });
  return () => signal.removeEventListener('abort', dispose);
}
