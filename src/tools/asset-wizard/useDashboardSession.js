import { useCallback, useEffect, useRef, useState } from 'react';
import { readShelf, setShelfDeleted } from './draftShelf.js';

export default function useDashboardSession() {
  const [drafts, setDrafts] = useState([]);
  const [status, setStatus] = useState('本地工作区');
  const latest = useRef(null);

  const refreshDrafts = useCallback(async () => {
    const request = Symbol();
    latest.current = request;
    const { items, available } = await readShelf();
    if (request === latest.current) {
      setDrafts(items);
      setStatus(available ? '本地工作区' : '项目库暂不可用，仅显示本机快照');
    }
  }, []);

  useEffect(() => {
    void refreshDrafts();
    return () => {
      latest.current = null;
    };
  }, [refreshDrafts]);

  const setDraftDeleted = useCallback(
    async (id, deletedAt = Date.now()) => {
      await setShelfDeleted(id, deletedAt);
      await refreshDrafts();
    },
    [refreshDrafts]
  );

  return { drafts, status, refreshDrafts, setDraftDeleted };
}
