// IndexedDB transactions are asynchronous; serialize them so a fast sequence of
// reducer updates cannot let an older snapshot finish after a newer one.
export function createSerialQueue() {
  let tail = Promise.resolve();
  return {
    enqueue(task) {
      const next = tail.then(task);
      tail = next.catch(() => {});
      return next;
    }
  };
}

export function createDraftWriter(writeCurrent, writeDraft) {
  const queue = createSerialQueue();
  return {
    save(draft) {
      const raw = JSON.stringify(draft);
      if (raw.length > 4_000_000 || draft.journal.length > 12000) throw Error('草稿超过容量');

      // Reload uses localStorage; a slow IndexedDB transaction must not delay the current draft.
      let current = false;
      try {
        writeCurrent(raw);
        current = true;
      } catch {}
      const archived = queue.enqueue(() => writeDraft(draft.workspaceId, draft));
      return { current, archived };
    },
    afterWrites(task) {
      return queue.enqueue(task);
    }
  };
}
