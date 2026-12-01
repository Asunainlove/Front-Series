import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Cloud,
  Copy,
  FolderOpen,
  LogIn,
  LogOut,
  RefreshCw,
  Save,
  Share2,
  ShieldCheck,
  Smartphone,
  UserRound,
  X
} from 'lucide-react';
import { restore } from '../model.js';
import BitsSearchField from '../BitsSearchField.jsx';
import { readDraft } from '../storage.js';
import { CURRENT_DRAFT_KEY, LEGACY_DRAFT_KEY } from '../workbenchSession.js';
import {
  authenticate,
  createProjectShare,
  createRevisionBook,
  endSession,
  equalJson,
  getProject,
  getSession,
  getWorkspaceInfo,
  listProjects,
  makeShareUrl,
  notifySessionChanged,
  revokeProjectShare,
  syncProjectDocument,
  subscribeSessionChanges
} from './api.js';
import './account.css';

const stageNames = ['项目设置', '组件资产', '动效资产', '页面布局', '装配与交付'];

function prepareProject(project) {
  if (!project || typeof project.id !== 'string' || !project.id.trim()) throw new Error('当前项目缺少有效 ID。');
  if (!project.document || typeof project.document !== 'object' || Array.isArray(project.document)) {
    throw new Error('项目文档格式无效，无法保存到云端。');
  }
  const name = typeof project.name === 'string' ? project.name.trim() : '';
  if (!name || name.length > 120) throw new Error('请先设置项目名称（不超过 120 个字符）。');
  if (!Number.isInteger(project.stage) || project.stage < 0 || project.stage > 4) {
    throw new Error('当前项目阶段无效，无法保存。');
  }

  let restored;
  try {
    restored = restore(JSON.stringify(project.document));
  } catch (error) {
    throw new Error(`项目记录校验失败：${error.message || '无法恢复项目文档'}`);
  }
  if (restored.state.project.name !== name || restored.state.stage !== project.stage) {
    throw new Error('项目摘要与可恢复的设计记录不一致。请刷新工作区后再保存。');
  }
  const document = { ...project.document, journal: restored.journal, name, stage: project.stage };
  delete document.journalArchive;
  return { document, restored };
}

function formatExpiry(value) {
  const time = Date.parse(value || '');
  return Number.isFinite(time)
    ? new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }).format(time)
    : '';
}

// Archived drafts contain the replay log; the editor supplies a full design document.
async function replacementWarning(project, prepared, current) {
  try {
    const archive = await readDraft(project.id);
    const raw = localStorage.getItem(CURRENT_DRAFT_KEY) ?? localStorage.getItem(LEGACY_DRAFT_KEY);
    const latest = raw && JSON.parse(raw);
    const drafts = [archive, latest?.workspaceId === project.id ? latest : null];
    const differentDraft = drafts.some(draft => {
      if (!draft) return false;
      const local = restore(JSON.stringify(draft));
      return (
        local.state.schemaVersion !== prepared.restored.state.schemaVersion ||
        !equalJson(local.journal, prepared.restored.journal)
      );
    });
    const editing = current.current;
    if (
      !differentDraft &&
      (editing?.id !== project.id || equalJson(prepareProject(editing).document, prepared.document))
    )
      return '';
    return '本机的同 ID 草稿与云端内容不同，打开将替换本地草稿。';
  } catch {
    return '无法核对这台设备的草稿，打开可能会替换同 ID 的本地内容。';
  }
}

function AccountContents({ session, currentProject, onOpenProject }) {
  const { user, signal } = session;
  const [book] = useState(() => user && createRevisionBook(user.id));
  const [authMode, setAuthMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [projects, setProjects] = useState([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [projectsError, setProjectsError] = useState('');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState(null);
  const [conflictedIds, setConflictedIds] = useState(() => new Set());
  const [lastSynced, setLastSynced] = useState(null);
  const [share, setShare] = useState(null);
  const [confirmShare, setConfirmShare] = useState(false);
  const [copied, setCopied] = useState(false);
  const shareField = useRef(null);
  const actionPending = useRef(false);
  const listSequence = useRef(0);
  const editing = useRef(currentProject);
  useLayoutEffect(() => {
    editing.current = currentProject;
  }, [currentProject]);

  const currentId = currentProject?.id || '';
  const currentPrepared = useMemo(() => {
    try {
      return currentProject ? prepareProject(currentProject) : null;
    } catch {
      return null;
    }
  }, [currentProject]);
  const currentIsShareable = Boolean(currentProject?.stage === 4 && currentPrepared?.restored.state.pages.length);
  const remote = projects.find(item => item.id === currentId);
  const baseRevision = currentId && book ? book.get(currentId) : null;
  const currentConflicted =
    conflictedIds.has(currentId) || (baseRevision !== null && remote && remote.revision !== baseRevision);
  const currentIsSaved =
    !currentConflicted &&
    currentPrepared &&
    lastSynced?.id === currentId &&
    equalJson(lastSynced.document, currentPrepared.document);
  const filteredProjects = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    return projects.filter(project => !normalized || project.name.toLocaleLowerCase().includes(normalized));
  }, [projects, query]);

  const refreshProjects = useCallback(async () => {
    const sequence = ++listSequence.current;
    const active = () => !signal.aborted && listSequence.current === sequence;
    setProjectsLoading(true);
    setProjectsError('');
    try {
      const items = await listProjects(signal);
      if (active()) setProjects(items);
    } catch (error) {
      if (active()) {
        if (error.status === 401) notifySessionChanged();
        else setProjectsError(error.message || '无法读取云端项目。');
      }
    } finally {
      if (active()) setProjectsLoading(false);
    }
  }, [signal]);

  useEffect(() => {
    if (user) void refreshProjects();
  }, [user, refreshProjects]);

  useEffect(() => {
    setShare(null);
    setConfirmShare(false);
    setCopied(false);
  }, [currentId]);

  async function runAction(label, work) {
    if (signal.aborted || actionPending.current) return;
    actionPending.current = true;
    setBusy(label);
    setNotice(null);
    try {
      await work();
    } catch (error) {
      if (signal.aborted) return;
      if (user && error.status === 401) notifySessionChanged();
      else setNotice({ type: 'error', text: error.message || '操作失败，请重试。' });
    } finally {
      if (!signal.aborted) {
        actionPending.current = false;
        setBusy('');
      }
    }
  }

  function submitAuth(event) {
    event.preventDefault();
    return runAction('auth', async () => {
      await authenticate(authMode, email.trim(), password, signal);
      signal.throwIfAborted();
      notifySessionChanged();
    });
  }

  function signOut() {
    return runAction('logout', async () => {
      await endSession(signal);
      signal.throwIfAborted();
      notifySessionChanged();
    });
  }

  function acknowledge(record) {
    signal.throwIfAborted();
    book.acknowledge(record.id, record.revision);
    setLastSynced(record);
    setConflictedIds(ids => {
      const next = new Set(ids);
      next.delete(record.id);
      return next;
    });
    // A list fetched before this write/open cannot replace the newer metadata.
    ++listSequence.current;
    setProjectsLoading(false);
    setProjectsError('');
    setProjects(items => [record, ...items.filter(item => item.id !== record.id)]);
  }

  async function persistCurrent() {
    const { id } = currentProject;
    const { document } = prepareProject(currentProject);
    try {
      const saved = await syncProjectDocument(id, document, book.get(id), signal);
      acknowledge(saved);
      return saved;
    } catch (error) {
      if (!signal.aborted && error.status === 409) {
        setConflictedIds(ids => new Set(ids).add(id));
        void refreshProjects();
      }
      throw error;
    }
  }

  function saveCurrent() {
    return runAction('save', async () => {
      const saved = await persistCurrent();
      signal.throwIfAborted();
      setNotice({ type: 'success', text: `设计已同步到云端版本 ${saved.revision}。` });
    });
  }

  function openCloudProject(item) {
    return runAction(`open:${item.id}`, async () => {
      const project = await getProject(item.id, signal);
      signal.throwIfAborted();
      const prepared = prepareProject(project);
      const warning = await replacementWarning(project, prepared, editing);
      signal.throwIfAborted();
      if (
        warning &&
        !window.confirm(`${warning}\n打开「${project.name}」的云端版本 ${project.revision}？取消可保留本地草稿。`)
      )
        return;
      const opened = onOpenProject({ ...project, restored: prepared.restored });
      // A synchronous parent may navigate/unmount as soon as it adopts the document.
      if (opened && typeof opened.then === 'function') await opened;
      acknowledge(project);
      setShare(null);
      setNotice({ type: 'success', text: `已打开「${project.name}」的云端版本 ${project.revision}。` });
    });
  }

  function createShare() {
    setConfirmShare(false);
    return runAction('share', async () => {
      // Recheck the actual server document even if this panel saw a successful save earlier.
      await persistCurrent();
      signal.throwIfAborted();
      const shared = await createProjectShare(currentId, signal);
      signal.throwIfAborted();
      let shareOrigin = null;
      let originNotice = '';
      try {
        ({ shareOrigin } = await getWorkspaceInfo(signal));
      } catch {
        signal.throwIfAborted();
        originNotice = '已使用当前网站地址生成链接，请确认接收者可访问。';
      }
      signal.throwIfAborted();
      setShare({ projectId: currentId, url: makeShareUrl(shared.token, shareOrigin), expiresAt: shared.expiresAt });
      setCopied(false);
      setNotice({ type: 'success', text: originNotice || '已为云端设计生成只读分享链接。' });
    });
  }

  function revokeShare(id) {
    return runAction('revoke', async () => {
      await revokeProjectShare(id, signal);
      signal.throwIfAborted();
      setShare(link => (link?.projectId === id ? null : link));
      setCopied(false);
      setNotice({ type: 'success', text: '此项目的只读分享链接已撤销。' });
    });
  }

  async function copyShareUrl() {
    try {
      await navigator.clipboard.writeText(share.url);
    } catch {
      if (signal.aborted) return;
      const field = shareField.current;
      field?.focus();
      field?.select();
      if (!field || !document.execCommand?.('copy')) {
        setNotice({ type: 'error', text: '请手动选择并复制分享地址。' });
        return;
      }
    }
    if (signal.aborted) return;
    setCopied(true);
    setNotice({ type: 'success', text: '分享地址已复制。' });
  }

  async function shareLink() {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: `${currentProject.name} · Front-Series`, text: '只读装配预览', url: share.url });
        if (!signal.aborted) setNotice({ type: 'success', text: '已打开系统分享面板。' });
        return;
      } catch (error) {
        if (signal.aborted || error?.name === 'AbortError') return;
      }
    }
    await copyShareUrl();
  }

  return (
    <>
      {user ? (
        <>
          <section className="fs-account-user" aria-label="当前账号">
            <span className="fs-avatar">
              <UserRound size={19} aria-hidden="true" />
            </span>
            <div className="fs-account-user-copy">
              <small>已登录账号</small>
              <strong>{user.email}</strong>
            </div>
            <button
              className="fs-secondary-button fs-signout"
              type="button"
              onClick={() => void signOut()}
              disabled={Boolean(busy)}
            >
              <LogOut size={15} aria-hidden="true" />
              <span>退出</span>
            </button>
          </section>

          <section className="fs-current-project" aria-labelledby="fs-current-title">
            <div className="fs-section-heading">
              <div>
                <p className="fs-eyebrow">当前工作区</p>
                <h3 id="fs-current-title">{currentProject?.name || '尚未设置项目'}</h3>
              </div>
              {currentProject && <span className="fs-stage-label">{stageNames[currentProject.stage] || '项目'}</span>}
            </div>
            {currentProject ? (
              <>
                <div className="fs-current-meta">
                  <span>
                    云端版本 {remote?.revision ?? baseRevision ?? '待确认'}
                    {currentConflicted && baseRevision !== null && ` · 本地基于版本 ${baseRevision}`}
                  </span>
                  <span className={currentIsSaved ? 'is-saved' : 'is-unsaved'}>
                    {currentIsSaved ? (
                      <>
                        <Check size={13} />
                        已同步
                      </>
                    ) : currentConflicted ? (
                      '需核对版本'
                    ) : lastSynced?.id === currentId ? (
                      '有未同步更改'
                    ) : (
                      '待核对本地草稿'
                    )}
                  </span>
                </div>
                <div className="fs-account-actions">
                  <button
                    className="fs-primary-button"
                    type="button"
                    onClick={() => void saveCurrent()}
                    disabled={Boolean(busy) || currentConflicted}
                  >
                    <Save size={15} aria-hidden="true" />
                    <span>{remote || baseRevision !== null ? '更新云端版本' : '保存到云端'}</span>
                  </button>
                  <button
                    className="fs-secondary-button"
                    type="button"
                    onClick={() => setConfirmShare(true)}
                    disabled={Boolean(busy) || currentConflicted || !currentIsShareable}
                  >
                    <Share2 size={15} aria-hidden="true" />
                    <span>分享只读预览</span>
                  </button>
                </div>
                {!currentIsShareable && (
                  <p className="fs-share-requirement">只读装配预览仅支持已完成且包含页面的项目。</p>
                )}
                {currentConflicted && (
                  <p className="fs-inline-warning" role="alert">
                    <AlertCircle size={15} />
                    云端版本有冲突。请从下方显式打开最新版本；不会自动覆盖任何一方。
                  </p>
                )}
                {confirmShare && !currentConflicted && (
                  <div className="fs-share-confirm" role="alertdialog" aria-labelledby="fs-share-confirm-title">
                    <strong id="fs-share-confirm-title">确认生成只读链接</strong>
                    <p>
                      {currentIsSaved
                        ? '接收者只能查看当前已保存的版本。继续生成链接？'
                        : '将先核对云端版本。有本地更改时会按编辑基线保存，再生成只读链接。'}
                    </p>
                    <div>
                      <button
                        className="fs-secondary-button"
                        type="button"
                        onClick={() => setConfirmShare(false)}
                        disabled={Boolean(busy)}
                      >
                        取消
                      </button>
                      <button
                        className="fs-primary-button"
                        type="button"
                        onClick={() => void createShare()}
                        disabled={Boolean(busy)}
                      >
                        <ShieldCheck size={15} />
                        确认并继续
                      </button>
                    </div>
                  </div>
                )}
                {share?.projectId === currentId && (
                  <div className="fs-share-result">
                    <label htmlFor="fs-share-url">只读分享链接</label>
                    <div className="fs-share-url-row">
                      <input
                        id="fs-share-url"
                        ref={shareField}
                        className="fs-share-url"
                        type="url"
                        value={share.url}
                        readOnly
                        onFocus={event => event.target.select()}
                      />
                      <button
                        className="fs-icon-button"
                        type="button"
                        aria-label="系统分享或复制链接"
                        title="系统分享或复制链接"
                        onClick={() => void shareLink()}
                      >
                        <Share2 size={16} />
                      </button>
                      <button
                        className="fs-icon-button"
                        type="button"
                        aria-label={copied ? '已复制' : '复制分享地址'}
                        title="复制分享地址"
                        onClick={() => void copyShareUrl()}
                      >
                        {copied ? <Check size={16} /> : <Copy size={16} />}
                      </button>
                    </div>
                    <div className="fs-share-footnote">
                      <span>
                        {share.expiresAt ? `有效期至 ${formatExpiry(share.expiresAt)}` : '只读链接显示云端最新保存版本'}
                      </span>
                    </div>
                  </div>
                )}
                {(remote || baseRevision !== null || share?.projectId === currentId) && (
                  <div className="fs-share-footnote">
                    <span>撤销后，之前发出的链接将失效。</span>
                    <button type="button" onClick={() => void revokeShare(currentId)} disabled={Boolean(busy)}>
                      撤销链接
                    </button>
                  </div>
                )}
              </>
            ) : (
              <p className="fs-muted-copy">请先打开或创建一个项目，再保存到云端。</p>
            )}
          </section>

          <section className="fs-cloud-projects" aria-labelledby="fs-cloud-title">
            <div className="fs-section-heading fs-cloud-heading">
              <div>
                <p className="fs-eyebrow">跨设备同步</p>
                <h3 id="fs-cloud-title">
                  云端项目 <span>{projects.length}</span>
                </h3>
              </div>
              <button
                className="fs-icon-button"
                type="button"
                aria-label="刷新云端项目"
                title="刷新云端项目"
                onClick={() => void refreshProjects()}
                disabled={projectsLoading || Boolean(busy)}
              >
                <RefreshCw size={16} className={projectsLoading ? 'is-spinning' : ''} />
              </button>
            </div>
            <BitsSearchField
              label="搜索云端项目"
              value={query}
              onChange={setQuery}
              placeholder="搜索云端项目…"
              shortcut={false}
            />
            {projectsLoading && !projects.length ? (
              <div className="fs-account-loading" role="status">
                <RefreshCw size={16} className="is-spinning" />
                正在读取云端项目…
              </div>
            ) : projectsError ? (
              <div className="fs-account-empty" role="status">
                <AlertCircle size={18} />
                <p>{projectsError}</p>
              </div>
            ) : filteredProjects.length ? (
              <ul className="fs-cloud-list">
                {filteredProjects.map(project => (
                  <li className="fs-cloud-item" key={project.id}>
                    <span className="fs-cloud-project-icon">
                      <FolderOpen size={16} aria-hidden="true" />
                    </span>
                    <span className="fs-cloud-project-copy">
                      <strong title={project.name}>{project.name}</strong>
                      <small>
                        {stageNames[project.stage] || '项目'} · 版本 {project.revision}
                      </small>
                    </span>
                    <button
                      className="fs-open-project"
                      type="button"
                      onClick={() => void openCloudProject(project)}
                      disabled={Boolean(busy) || !onOpenProject}
                    >
                      <span>{busy === `open:${project.id}` ? '打开中…' : '打开'}</span>
                    </button>
                    {project.id !== currentId && (
                      <button
                        type="button"
                        className="fs-secondary-button"
                        aria-label={`撤销「${project.name}」的分享链接`}
                        onClick={() => void revokeShare(project.id)}
                        disabled={Boolean(busy)}
                      >
                        撤销链接
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <div className="fs-account-empty">
                <FolderOpen size={19} aria-hidden="true" />
                <p>{query ? '没有匹配的云端项目。' : '还没有云端项目。保存当前设计后，它会出现在这里。'}</p>
              </div>
            )}
          </section>
        </>
      ) : (
        <section className="fs-auth-panel" aria-labelledby="fs-auth-title">
          <div className="fs-auth-intro">
            <span className="fs-auth-icon">
              <Smartphone size={20} aria-hidden="true" />
            </span>
            <div>
              <p className="fs-eyebrow">设备间同步</p>
              <h3 id="fs-auth-title">{authMode === 'register' ? '创建账号' : '登录 Front-Series'}</h3>
              <p>登录后保存云端项目，并在手机查看只读装配预览。</p>
            </div>
          </div>
          <form className="fs-auth-form" onSubmit={submitAuth}>
            <label>
              邮箱
              <input
                type="email"
                name="email"
                autoComplete="username"
                required
                maxLength={254}
                value={email}
                onChange={event => setEmail(event.target.value)}
                placeholder="name@example.com"
                autoFocus
              />
            </label>
            <label>
              密码
              <input
                type="password"
                name="password"
                autoComplete={authMode === 'register' ? 'new-password' : 'current-password'}
                required
                minLength={authMode === 'register' ? 8 : undefined}
                maxLength={1024}
                value={password}
                onChange={event => setPassword(event.target.value)}
                placeholder={authMode === 'register' ? '至少 8 位' : '输入密码'}
              />
            </label>
            <button className="fs-primary-button fs-auth-submit" type="submit" disabled={busy === 'auth'}>
              <LogIn size={16} aria-hidden="true" />
              <span>{busy === 'auth' ? '正在验证…' : authMode === 'register' ? '注册并登录' : '登录'}</span>
            </button>
          </form>
          <p className="fs-auth-switch">
            {authMode === 'register' ? '已经有账号？' : '还没有账号？'}
            <button
              type="button"
              onClick={() => {
                setAuthMode(authMode === 'register' ? 'login' : 'register');
                setNotice(null);
              }}
            >
              {authMode === 'register' ? '登录' : '创建账号'}
            </button>
          </p>
          {session.error && (
            <p className="fs-auth-service-note" role="alert">
              {session.error}
            </p>
          )}
        </section>
      )}
      {notice && (
        <p className={`fs-account-notice is-${notice.type}`} role={notice.type === 'error' ? 'alert' : 'status'}>
          {notice.type === 'error' ? <AlertCircle size={15} /> : <Check size={15} />}
          {notice.text}
        </p>
      )}
    </>
  );
}

export default function AccountPanel({ currentProject, onOpenProject, open, onClose }) {
  const [started, setStarted] = useState(false);
  const [session, setSession] = useState(null);
  const dialogRef = useRef(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    if (open) setStarted(true);
  }, [open]);

  useLayoutEffect(() => {
    if (!started) return;
    let controller;
    let generation = 0;
    function checkSession() {
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      const key = ++generation;
      setSession(null);
      getSession(signal).then(
        user => {
          if (!signal.aborted) setSession({ key, signal, user });
        },
        error => {
          if (!signal.aborted) setSession({ key, signal, user: null, error: error.message });
        }
      );
    }
    const unsubscribe = subscribeSessionChanges(checkSession);
    checkSession();
    return () => {
      controller.abort();
      unsubscribe();
    };
  }, [started]);

  return (
    <div className="fs-account">
      <dialog
        ref={dialogRef}
        className="fs-account-dialog"
        aria-labelledby="fs-account-title"
        onClose={onClose}
        onClick={event => {
          if (event.target === dialogRef.current) dialogRef.current.close();
        }}
      >
        <div className="fs-account-dialog-inner">
          <header className="fs-account-header">
            <div className="fs-account-heading">
              <span className="fs-account-mark">
                <Cloud size={17} aria-hidden="true" />
              </span>
              <div>
                <h2 id="fs-account-title">账号与云端项目</h2>
                <p>跨设备保存与只读预览</p>
              </div>
            </div>
            <button
              className="fs-icon-button"
              type="button"
              aria-label="关闭"
              onClick={() => dialogRef.current.close()}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </header>
          {session ? (
            <AccountContents
              key={session.key}
              session={session}
              currentProject={currentProject}
              onOpenProject={onOpenProject}
            />
          ) : (
            <div className="fs-account-loading" role="status">
              <RefreshCw size={17} />
              正在检查登录状态…
            </div>
          )}
        </div>
      </dialog>
    </div>
  );
}
