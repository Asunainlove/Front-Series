import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowLeft, RefreshCw, Smartphone } from 'lucide-react';
import Canvas from '../Canvas.jsx';
import { restore } from '../model.js';
import { getSharedProject, PREVIEW_REFRESH_MS } from './api.js';
import '../workbench.css';
import './account.css';

export default function SharedProjectView({ token }) {
  const [project, setProject] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [pageId, setPageId] = useState('');
  const knownRevision = useRef(null);

  useEffect(() => {
    const previous = document.title;
    document.title = project ? `${project.name} · 只读预览` : 'Front-Series · 只读预览';
    return () => { document.title = previous; };
  }, [project]);

  useEffect(() => {
    const controller = new AbortController();
    let busy = false;
    async function refresh() {
      if (busy || controller.signal.aborted) return;
      busy = true;
      setLoading(true);
      try {
        if (!/^[A-Za-z0-9_-]{43}$/.test(token || '')) throw Error('分享地址不完整，请重新打开作者提供的链接。');
        const record = await getSharedProject(token, controller.signal);
        if (controller.signal.aborted) return;
        if (knownRevision.current !== record.revision) {
          const { state } = restore(JSON.stringify(record.document));
          if (state.unlocked < 4 || !state.pages.length) throw Error('请作者先完成装配并保存到账号。');
          knownRevision.current = record.revision;
          setProject({ id: record.id, name: state.project.name, revision: record.revision, state });
        }
        setError('');
      } catch (cause) {
        if (controller.signal.aborted) return;
        knownRevision.current = null;
        setProject(null);
        setError(cause.status === 404 ? '分享链接已失效或已撤销，请向作者索取新链接。' : cause.message);
      } finally {
        busy = false;
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void refresh();
    const checkVisible = () => { if (!document.hidden) void refresh(); };
    const timer = window.setInterval(checkVisible, PREVIEW_REFRESH_MS);
    document.addEventListener('visibilitychange', checkVisible);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', checkVisible);
    };
  }, [token, retry]);

  const page = project?.state.pages.find(item => item.id === pageId) || project?.state.pages[0];
  return (
    <main className="fs-shared-view" aria-label="只读项目预览">
      <header className="fs-shared-header">
        <Link className="fs-shared-back" to="/asset-wizard" replace aria-label="返回工作台"><ArrowLeft size={17} />返回工作台</Link>
        <div className="fs-shared-title"><p>FRONT-SERIES</p><h1>{project?.name || '装配预览'}</h1></div>
        <button className="fs-shared-refresh" type="button" aria-label="立即刷新预览" onClick={() => setRetry(n => n + 1)} disabled={loading}>
          <RefreshCw size={16} className={loading ? 'is-spinning' : ''} />
        </button>
      </header>
      <div className="fs-shared-meta">
        <span><Smartphone size={14} />手机只读预览</span>
        {project && <span>版本 {project.revision}</span>}
      </div>
      {project ? (
        <section className="fs-shared-canvas" aria-label="最终装配预览">
          <div className="fs-shared-page-title"><span>{project.state.project.type}</span><h2>{page?.name}</h2></div>
          <div className="wb"><Canvas state={project.state} final fixedDevice="phone" onPageChange={setPageId} /></div>
        </section>
      ) : error ? (
        <section className="fs-shared-state is-error" role="alert">
          <AlertCircle size={21} /><h2>预览暂不可用</h2><p>{error}</p>
          <button type="button" onClick={() => setRetry(n => n + 1)} disabled={loading}>重新加载</button>
        </section>
      ) : <section className="fs-shared-state" role="status"><RefreshCw size={21} className="is-spinning" /><p>正在载入装配页面…</p></section>}
      <footer className="fs-shared-footer">每 15 秒检查作者保存的新版本</footer>
    </main>
  );
}
