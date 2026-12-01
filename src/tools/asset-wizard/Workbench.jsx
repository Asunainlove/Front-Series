import './workbench.css';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { download, manifest, brief, staticPreview } from './delivery.js';
import { update } from './model.js';
import useWorkbenchSession from './useWorkbenchSession.js';
import { WorkspaceHeader, StageHeading } from './WorkspaceHeader.jsx';
import ProjectSetup from './ProjectSetup.jsx';
import Candidates from './Candidates.jsx';
import Canvas from './Canvas.jsx';
import DraftRecovery from './DraftRecovery.jsx';
import ProjectDashboard from './ProjectDashboard.jsx';
import AccountPanel from './account/AccountPanel.jsx';
import { assemblyExamples } from './studioExample.js';
import { newWorkspaceId } from './workbenchSession.js';

const HistoryPanel = import.meta.env.DEV ? lazy(() => import('./HistoryPanel.jsx')) : null;

function DeliveryActions({ state, journal }) {
  const [message, setMessage] = useState('');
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
        <button type="button" onClick={() => download('project.json', 'application/json', manifest(state, journal))}>
          导出项目 JSON
        </button>
        <button type="button" onClick={() => download('AI-BRIEF.md', 'text/markdown', brief(state))}>
          导出实施说明
        </button>
        <button type="button" onClick={() => download('assembly.html', 'text/html', staticPreview(state))}>
          导出静态 HTML
        </button>
      </div>
      <p role="status" className="wb-action-status">
        {message}
      </p>
    </>
  );
}

export default function Workbench() {
  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Front-Series — 设计素材工作台';
    return () => {
      document.title = previousTitle;
    };
  }, []);
  const session = useWorkbenchSession();
  const { state, send, workspaceId, journal, document: currentDocument } = session;
  const [showDashboard, setShowDashboard] = useState(true);
  const [importNotice, setImportNotice] = useState(null);
  const justImported = importNotice?.id === workspaceId;
  const stageTitle = useRef(null);
  const focusedImport = useRef(null);
  useEffect(() => {
    if (showDashboard) return;
    const focusForImport = justImported && focusedImport.current !== workspaceId;
    if (focusForImport) focusedImport.current = workspaceId;
    if (state.stage !== 4 && !focusForImport) return;
    const heading = stageTitle.current;
    heading.focus({ preventScroll: true });
    if (heading.getBoundingClientRect().top < 0 || heading.getBoundingClientRect().bottom > window.innerHeight) {
      heading.scrollIntoView({ block: 'start' });
    }
  }, [showDashboard, state.stage, workspaceId, justImported]);
  const accountProject = useMemo(() => state.project.name ? {
    id: workspaceId, name: state.project.name, stage: state.stage, document: currentDocument
  } : null, [workspaceId, state.project.name, state.stage, currentDocument]);
  function openCloudProject(project) {
    send({ type: 'replace', data: project.restored, workspaceId: project.id });
    setShowDashboard(false);
  }
  if (showDashboard) {
    return (
      <ProjectDashboard
        drafts={session.drafts}
        status={session.status}
        headerAction={<AccountPanel onOpenProject={openCloudProject} />}
        importAction={
          <DraftRecovery session={session} asDialog onImported={(message, id) => {
            setImportNotice({ message, id });
            setShowDashboard(false);
          }} />
        }
        examples={assemblyExamples}
        onOpenExample={example => {
          send({ type: 'replace', data: example.create(), workspaceId: newWorkspaceId() });
          setShowDashboard(false);
        }}
        onOpen={async id => {
          await session.openDraft(id);
          setShowDashboard(false);
        }}
        onCreate={() => {
          session.createWorkspace();
          setShowDashboard(false);
        }}
        onDelete={id => session.setDraftDeleted(id)}
        onRestore={id => session.setDraftDeleted(id, null)}
      />
    );
  }
  const isAssetStage = state.stage === 1 || state.stage === 2;
  function sendAsset(action) {
    if (update(state, action) === state) return false;
    send(action);
    return true;
  }
  return (
    <main className="wb">
      <WorkspaceHeader
        state={state}
        status={session.status}
        onVisit={stage => send({ type: 'visit', stage })}
        headerAction={<AccountPanel currentProject={accountProject} onOpenProject={openCloudProject} />}
      />
      <div className="wb-wrap">
        <section className="wb-work">
          <StageHeading session={session} titleRef={stageTitle} />
          {justImported && (
            <p className="wb-import-notice" role="status">{importNotice.message}</p>
          )}
          {state.stage === 0 && (
            <ProjectSetup
              key={JSON.stringify([workspaceId, state.project.name, state.project.type])}
              project={state.project}
              send={send}
            />
          )}
          {isAssetStage && (
            <Candidates key={`${workspaceId}/${state.stage}/${state.schemaVersion}`} state={state} send={sendAsset} />
          )}
          {state.stage >= 3 && (
            <Canvas key={workspaceId} state={state} send={send} final={state.stage === 4} />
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
