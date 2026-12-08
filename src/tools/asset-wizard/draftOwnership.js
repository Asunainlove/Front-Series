import { newWorkspaceId } from './workspaceIdentity.js';

const cancelOpen = message => Object.assign(Error(message), { code: 'DRAFT_OPEN_CANCELLED' });
const noop = () => {};

// A lock covers the read, the live editor and its last pending write. Merely locking each
// write would serialize two stale histories, not prevent one from replacing the other.
export function tryDraftLock(id, locks = globalThis.navigator?.locks) {
  if (!locks) return Promise.resolve({ status: 'unavailable' });
  return new Promise((resolve, reject) => {
    locks
      .request(`front-series:draft-editor:${id}`, { ifAvailable: true }, lock => {
        if (!lock) {
          resolve({ status: 'busy' });
          return;
        }
        return new Promise(release => resolve({ status: 'held', release }));
      })
      .catch(reject);
  }).catch(error => {
    if (error?.name === 'SecurityError' || error?.name === 'NotAllowedError') return { status: 'unavailable' };
    throw error;
  });
}

export function createDraftOwnership({ acquire = tryDraftLock, newId = newWorkspaceId, confirmCopy } = {}) {
  let current = null;
  let opening = false;
  let closed = false;
  function checkLive() {
    if (closed) throw cancelOpen('工作区已关闭。');
  }
  async function claimCopy(sourceId) {
    const copyId = newId();
    if (copyId === sourceId) throw Error('无法创建独立草稿副本，原草稿未更改。');
    return claim(copyId, true);
  }

  async function claim(id, fresh) {
    if (current?.id === id) return current;
    const result = await acquire(id);
    if (result.status === 'held') return { id, release: result.release };
    checkLive();
    if (fresh && result.status === 'unavailable') return { id, release: noop };
    if (fresh) throw Error('新草稿 ID 已被占用，请重试。');
    const reason = result.status === 'busy' ? '另一个标签页正在编辑这份草稿。' : '此环境无法协调多个标签页的写入。';
    if (!confirmCopy(`${reason}打开独立副本继续编辑？原草稿不会被覆盖。`)) {
      throw cancelOpen('已取消打开，原草稿未更改。');
    }
    return claimCopy(id);
  }

  return {
    async open(id, { fresh = false, load, beforeAdopt, adopt }) {
      checkLive();
      if (opening) throw Error('正在打开草稿，请稍候。');
      opening = true;
      const previous = current;
      let candidate;
      try {
        candidate = await claim(id, fresh);
        checkLive();
        const result = await load();
        checkLive();
        // Legacy copies may disagree even when no other editor is open. Leave both intact.
        if (result.copy && candidate.id === id) {
          if (candidate !== previous) candidate.release();
          candidate = null;
          candidate = await claimCopy(id);
          checkLive();
        }
        await beforeAdopt(result, candidate.id);
        checkLive();
        adopt(result, candidate.id);
        current = candidate;
        if (previous !== current) previous?.release();
        return current.id;
      } finally {
        if (candidate && candidate !== current && candidate !== previous) candidate.release();
        opening = false;
      }
    },
    close(drain = noop) {
      closed = true;
      const held = current;
      current = null;
      if (held) void Promise.resolve().then(drain).then(held.release, held.release);
    }
  };
}
