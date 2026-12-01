import { useEffect, useRef, useState } from 'react';
import { requestGit, openHistory } from './historyClient.js';
import { restore } from './model.js';

const parseLog = log =>
  log
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .map(row => {
      const [id, short, ...words] = row.split('\t');
      return { id, short, name: words.join(' ') };
    });
export default function HistoryPanel({ id, document, name, replaceDocument }) {
  const [attempt, retry] = useState(0),
    [ready, setReady] = useState(false),
    [connecting, setConnecting] = useState(true),
    [busy, setBusy] = useState(false),
    [conflict, setConflict] = useState(false);
  const [message, setMessage] = useState('连接本机 Git…'),
    [diff, setDiff] = useState(''),
    [commits, setCommits] = useState([]),
    [label, setLabel] = useState('');
  const first = useRef({ document, name }),
    revision = useRef(null),
    synced = useRef(''),
    queue = useRef(Promise.resolve());
  const base = '/projects/' + id + '/';
  useEffect(() => {
    let live = true;
    setReady(false);
    setConnecting(true);
    setConflict(false);
    setMessage('正在检查本机 Git 服务…');
    async function init() {
      const remote = await openHistory(id, first.current.document, first.current.name);
      const log = await requestGit(base + 'log');
      if (!live) return;
      synced.current = JSON.stringify(remote.document);
      revision.current = remote.revision;
      const different = synced.current !== JSON.stringify(first.current.document);
      setConflict(different);
      setCommits(parseLog(log.log));
      setReady(true);
      setMessage(different ? '浏览器与磁盘版本不同；两份均已保留。' : '项目 Git 已连接');
    }
    init()
      .catch(e => live && setMessage(e.message))
      .finally(() => live && setConnecting(false));
    return () => {
      live = false;
    };
  }, [id, base, attempt]);
  useEffect(() => {
    if (!ready || conflict || busy) return;
    let live = true;
    const timer = setTimeout(() => {
      queue.current = queue.current
        .catch(() => {})
        .then(async () => {
          if (!live || synced.current === JSON.stringify(document)) return;
          const remote = await requestGit(base + 'document', { document, expected: revision.current });
          revision.current = remote.revision;
          synced.current = JSON.stringify(remote.document);
          if (live) setMessage('设计已同步到磁盘 · 尚未自动提交');
        })
        .catch(e => {
          if (live) {
            setMessage(e.message);
            setConflict(e.status === 409);
          }
        });
    }, 500);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [base, ready, conflict, busy, document]);
  const act = async (action, commit) => {
    setBusy(true);
    setDiff('');
    try {
      await queue.current;
      const result = await requestGit(base + action, { document, expected: revision.current, commit, message: label });
      revision.current = result.revision;
      synced.current = JSON.stringify(result.document);
      if (action === 'diff') {
        setDiff(result.diff || '当前设计与最后的检查点一致');
        setMessage('已检查受控文件');
      }
      if (action === 'checkpoint') {
        setMessage(result.created ? '检查点已保存' : '设计没有变化');
        setLabel('');
      }
      if (action === 'restore') {
        if (!result.document) throw Error('该检查点没有设计记录');
        replaceDocument(restore(synced.current));
        setMessage(result.protectionCheckpoint ? '已保护当前设计并恢复所选版本' : '已恢复所选版本');
      }
      setCommits(parseLog((await requestGit(base + 'log')).log));
    } catch (e) {
      setMessage(e.message);
      if (e.status === 409) setConflict(true);
    } finally {
      setBusy(false);
    }
  };
  async function loadDisk() {
    try {
      const result = await requestGit(base + 'document');
      if (!result.document) throw Error('磁盘上没有设计记录');
      const data = restore(JSON.stringify(result.document));
      revision.current = result.revision;
      synced.current = JSON.stringify(result.document);
      replaceDocument(data);
      setConflict(false);
      setMessage('已载入磁盘版本');
    } catch (e) {
      setMessage(e.message);
    }
  }
  return (
    <details aria-busy={connecting || busy}>
      <summary>项目 Git 历史</summary>
      <p role="status">{message}</p>
      {!ready ? (
        <button disabled={connecting} onClick={() => retry(n => n + 1)}>
          {connecting ? '正在连接…' : '重新连接'}
        </button>
      ) : conflict ? (
        <>
          <p>如需保留浏览器修改，请先备份当前项目 JSON。</p>
          <button onClick={loadDisk}>载入磁盘版本</button>
        </>
      ) : (
        <fieldset disabled={busy}>
          <label>
            检查点名称
            <input
              value={label}
              maxLength={120}
              placeholder="例如：确定首页布局"
              onChange={e => setLabel(e.target.value)}
            />
          </label>
          <div className="wb-row">
            <button onClick={() => act('diff')}>查看设计差异</button>
            <button disabled={!label.trim()} onClick={() => act('checkpoint')}>
              保存检查点
            </button>
          </div>
          {diff && <pre className="wb-diff">{diff}</pre>}
          <ul className="wb-asset-list">
            {commits.map(c => (
              <li key={c.id}>
                <span>
                  {c.name} <code>{c.short}</code>
                </span>
                <button onClick={() => act('restore', c.id)}>保护并恢复</button>
              </li>
            ))}
          </ul>
        </fieldset>
      )}
    </details>
  );
}
