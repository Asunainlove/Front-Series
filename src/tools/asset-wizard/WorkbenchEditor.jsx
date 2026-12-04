import './workbench.css';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { update } from './model.js';
import useWorkbenchSession from './useWorkbenchSession.js';
import { WorkspaceHeader, StageHeading } from './WorkspaceHeader.jsx';
import ProjectSetup from './ProjectSetup.jsx';
import DraftRecovery from './DraftRecovery.jsx';
import AccountTrigger from './account/AccountTrigger.jsx';
import { newWorkspaceId } from './workbenchSession.js';
import { manifest } from './projectManifest.js';
import { download } from './download.js';

const HistoryPanel = import.meta.env.DEV ? lazy(() => import('./HistoryPanel.jsx')) : null;
const Canvas = lazy(() => import('./Canvas.jsx'));
const Candidates = lazy(() => import('./Candidates.jsx'));

function UnsavedBackup({ state, journal }) {
  const [message, setMessage] = useState('');

  function exportJson() {
    try {
      download('project-backup.json', 'application/json', manifest(state, journal));
      setMessage('完整项目 JSON（含编辑历史）已导出。');
    } catch (error) {
      setMessage(error.message || '项目 JSON 导出失败。');
    }
  }

  async function exportZip() {
    try {
      const { exportPackage } = await import('./archive.js');
      download('project-backup.zip', 'application/zip', exportPackage(state, journal));
      setMessage('完整 ZIP 备份（含编辑历史）已导出。');
    } catch (error) {
      setMessage(`${error.message || 'ZIP 备份导出失败。'} 请改用完整 JSON 备份。`);
    }
  }

  return (
    <aside className="wb-unsaved-backup" role="alert">
      <div>
        <strong>当前更改尚未保存</strong>
        <p>编辑仍保留在当前工作区。请先下载完整备份，再关闭或刷新页面。</p>
      </div>
      <div className="wb-row">
        <button type="button" onClick={exportJson}>
          下载完整 JSON（含历史）
        </button>
        <button type="button" onClick={exportZip}>
          下载 ZIP 备份
        </button>
      </div>
      {message && (
        <p className="wb-unsaved-status" role="status">
          {message}
        </p>
      )}
    </aside>
  );
}

function DeliveryActions({ state, journal }) {
  const [message, setMessage] = useState('');

  async function exportArtifact(name, type, createBody) {
    try {
      download(name, type, await createBody());
      setMessage(`${name} 已导出`);
    } catch (error) {
      setMessage(error.message || `${name} 导出失败`);
    }
  }

  async function exportZip() {
    try {
      const { exportPackage } = await import('./archive.js');
      download('workbench.zip', 'application/zip', exportPackage(state, journal));
      setMessage('素材包已导出');
    } catch (error) {
      setMessage(error.message);
    }
  }
  return (
    <>
      <div className="wb-row wb-delivery">
        <button type="button" className="wb-primary" onClick={exportZip}>
          导出完整 ZIP 素材包
        </button>
        <button
          type="button"
          onClick={() => void exportArtifact('project.json', 'application/json', () => manifest(state, journal))}
        >
          导出项目 JSON
        </button>
        <button
          type="button"
          onClick={() =>
            void exportArtifact('AI-BRIEF.md', 'text/markdown', async () =>
              (await import('./delivery.js')).brief(state)
            )
          }
        >
          导出实施说明
        </button>
        <button
          type="button"
          onClick={() =>
            void exportArtifact('assembly.html', 'text/html', async () =>
              (await import('./delivery.js')).staticPreview(state)
            )
          }
        >
          导出静态 HTML
        </button>
      </div>
      <p role="status" className="wb-action-status">
        {message}
      </p>
    </>
  );
}

/** The registry-backed editor is loaded only after a user opens or creates a workspace. */
export default function WorkbenchEditor({ request, onFailure }) {
  const session = useWorkbenchSession();
  const { state, send, workspaceId, journal, document: currentDocument } = session;
  const [ready, setReady] = useState(false);
  const { type, id, data, workspaceId: requestedWorkspaceId, key: requestKey, notice } = request;
  const stageTitle = useRef(null);
  const lifecycle = useRef({ session, send, onFailure });
  lifecycle.current = { session, send, onFailure };

  useEffect(() => {
    let active = true;
    async function activate() {
      try {
        const current = lifecycle.current;
        if (type === 'new') {
          current.session.createWorkspace();
        } else if (type === 'draft') {
          await current.session.openDraft(id);
        } else if (type === 'example') {
          const { createStudioExampleById } = await import('./studioExample.js');
          current.send({ type: 'replace', data: createStudioExampleById(id), workspaceId: newWorkspaceId() });
        } else if (type === 'cloud' || type === 'imported') {
          current.send({ type: 'replace', data, workspaceId: requestedWorkspaceId });
        } else {
          throw Error('无法识别的工作区打开方式。');
        }
        if (active) setReady(true);
      } catch (error) {
        if (active) lifecycle.current.onFailure?.(error);
      }
    }
    void activate();
    return () => {
      active = false;
    };
  }, [requestKey, type, id, data, requestedWorkspaceId]);

  useEffect(() => {
    if (!ready || state.stage !== 4) return;
    const heading = stageTitle.current;
    heading?.focus({ preventScroll: true });
    if (
      heading &&
      (heading.getBoundingClientRect().top < 0 || heading.getBoundingClientRect().bottom > window.innerHeight)
    ) {
      heading.scrollIntoView({ block: 'start' });
    }
  }, [ready, state.stage, workspaceId]);

  const accountProject = useMemo(
    () =>
      state.project.name
        ? {
            id: workspaceId,
            name: state.project.name,
            stage: state.stage,
            document: currentDocument
          }
        : null,
    [workspaceId, state.project.name, state.stage, currentDocument]
  );
  const isAssetStage = state.stage === 1 || state.stage === 2;

  function sendAsset(action) {
    if (session.historyLimitReached || update(state, action) === state) return false;
    send(action);
    return true;
  }

  if (!ready) {
    return (
      <p className="wb-loading" role="status">
        正在恢复工作区…
      </p>
    );
  }

  return (
    <main className="wb">
      <WorkspaceHeader
        state={state}
        status={session.status}
        onVisit={stage => send({ type: 'visit', stage })}
        headerAction={
          <AccountTrigger
            currentProject={accountProject}
            onOpenProject={project => send({ type: 'replace', data: project.restored, workspaceId: project.id })}
          />
        }
      />
      {session.historyLimitReached && (
        <aside className="wb-unsaved-backup" role="alert">
          <div>
            <strong>编辑历史已达到安全上限</strong>
            <p>
              为避免本地保存和导出失败，系统已暂停记录新修改。撤销一个或多个操作后可继续；处理前请不要刷新或关闭页面。
            </p>
          </div>
        </aside>
      )}
      {session.status === '请导出草稿备份' && <UnsavedBackup state={state} journal={journal} />}
      <div className="wb-wrap">
        <section className="wb-work">
          <StageHeading session={session} titleRef={stageTitle} />
          {notice && (
            <p className="wb-import-notice" role="status">
              {notice}
            </p>
          )}
          {state.stage === 0 && (
            <ProjectSetup
              key={JSON.stringify([workspaceId, state.project.name, state.project.type])}
              project={state.project}
              send={send}
            />
          )}
          {isAssetStage && (
            <Suspense fallback={<p role="status">正在打开素材画廊…</p>}>
              <Candidates key={`${workspaceId}/${state.stage}/${state.schemaVersion}`} state={state} send={sendAsset} />
            </Suspense>
          )}
          {state.stage >= 3 && (
            <Suspense fallback={<p role="status">正在打开响应式画布…</p>}>
              <Canvas key={workspaceId} state={state} send={send} final={state.stage === 4} />
            </Suspense>
          )}
          {state.stage === 4 && <DeliveryActions state={state} journal={journal} />}
        </section>
        {HistoryPanel && state.project.name && session.recovery === null && (
          <Suspense fallback={<p>载入历史…</p>}>
            <HistoryPanel
              key={workspaceId}
              id={workspaceId}
              name={state.project.name}
              document={session.document}
              replaceDocument={data => send({ type: 'replace', data })}
            />
          </Suspense>
        )}
        <DraftRecovery session={session} />
      </div>
    </main>
  );
}
