import { useCallback, useEffect, useState } from 'react';
import { listDrafts, markDraftDeleted } from './storage.js';

export default function useDashboardSession() {
  const [drafts, setDrafts] = useState([]);
  const [status, setStatus] = useState('本地工作区');

  const refreshDrafts = useCallback(async () => {
    try {
      const items = await listDrafts();
      setDrafts(items);
      setStatus('本地工作区');
      return items;
    } catch {
      setStatus('本地草稿暂不可用');
      return [];
    }
  }, []);

  useEffect(() => {
    let active = true;
    listDrafts().then(
      items => {
        if (active) {
          setDrafts(items);
          setStatus('本地工作区');
        }
      },
      () => {
        if (active) setStatus('本地草稿暂不可用');
      }
    );
    return () => {
      active = false;
    };
  }, []);

  const setDraftDeleted = useCallback(async (id, deletedAt = Date.now()) => {
    const changed = await markDraftDeleted(id, deletedAt);
    if (!changed) throw Error('草稿已不存在，请刷新项目列表。');
    await refreshDrafts();
  }, [refreshDrafts]);

  return { drafts, status, refreshDrafts, setDraftDeleted };
}
