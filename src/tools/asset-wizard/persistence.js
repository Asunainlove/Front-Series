import { MAX_PLAIN_JOURNAL_ENTRIES, prepareJournalDocument, prepareJournalDocumentAsync } from './documentCodec.js';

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

export function createDraftWriter(writeCurrent, writeDraft, confirmCurrent) {
  const queue = createSerialQueue();
  let saveVersion = 0;
  const preparations = new Set();

  function persist(draft, prepared, version, skipStale) {
    if (skipStale && version !== saveVersion) return { current: false, archived: Promise.resolve(null), stale: true };

    // Reload uses localStorage; a slow IndexedDB transaction must not delay the current draft.
    let current = false;
    try {
      writeCurrent(prepared.serialized, draft.workspaceId);
      current = true;
    } catch {}
    const archived = queue.enqueue(async () => {
      if (skipStale && version !== saveVersion) return null;
      const entry = await writeDraft(draft.workspaceId, prepared.document);
      if (current && entry && confirmCurrent) {
        // Cache housekeeping must not turn a committed archive into a failed save.
        try { confirmCurrent(prepared.serialized, draft.workspaceId); } catch {}
      }
      return entry;
    });
    return { current, archived, stale: false };
  }

  return {
    save(draft) {
      const version = ++saveVersion;
      return persist(draft, prepareJournalDocument(draft, { byCount: false }), version, false);
    },
    cancelPending() {
      saveVersion += 1;
    },
    saveAsync(draft) {
      const version = ++saveVersion;
      const delay = draft.journal.length > MAX_PLAIN_JOURNAL_ENTRIES ? 120 : 0;
      const preparation = new Promise((resolve, reject) => {
        setTimeout(() => {
          if (version !== saveVersion) {
            resolve(null);
            return;
          }
          prepareJournalDocumentAsync(draft, { byCount: false }).then(resolve, reject);
        }, delay);
      });
      const tracked = preparation.finally(() => preparations.delete(tracked));
      preparations.add(tracked);
      return tracked.then(prepared =>
        prepared
          ? persist(draft, prepared, version, true)
          : { current: false, archived: Promise.resolve(null), stale: true }
      );
    },
    async afterWrites(task) {
      // saveAsync reports preparation failures; they must not block unrelated operations.
      while (preparations.size) {
        await Promise.all([...preparations].map(preparation => preparation.catch(() => {})));
      }
      return queue.enqueue(task);
    }
  };
}
