const abortError = () => new DOMException('Export cancelled', 'AbortError');

export async function executeAbortableConversion(createConversion, { signal, onReady } = {}) {
  if (signal?.aborted) throw abortError();

  let conversion = null;
  let cancelled = false;
  let cancellation = null;
  let completed = false;
  const requestCancel = () => {
    cancelled = true;
    if (!conversion || cancellation) return cancellation;
    cancellation = Promise.resolve()
      .then(() => conversion.cancel())
      .catch(() => {});
    return cancellation;
  };
  const onAbort = () => {
    void requestCancel();
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    conversion = await createConversion();
    if (cancelled || signal?.aborted) {
      await requestCancel();
      throw abortError();
    }
    await onReady?.(conversion);
    if (cancelled || signal?.aborted) {
      await requestCancel();
      throw abortError();
    }
    await conversion.execute();
    if (cancelled || signal?.aborted) throw abortError();
    completed = true;
  } catch (error) {
    if (cancelled || signal?.aborted) throw abortError();
    throw error;
  } finally {
    signal?.removeEventListener('abort', onAbort);
    if (!completed && conversion) await requestCancel();
  }
}
