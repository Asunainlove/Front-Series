import './workbench.css';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import ProjectDashboard from './ProjectDashboard.jsx';
import AccountTrigger from './account/AccountTrigger.jsx';
import DraftImportTrigger from './DraftImportTrigger.jsx';
import useDashboardSession from './useDashboardSession.js';
import { assemblyExamples } from './exampleCatalog.js';
import { newWorkspaceId } from './workspaceIdentity.js';

const WorkbenchEditor = lazy(() => import('./WorkbenchEditor.jsx'));

function requestKey(type) {
  return `${type}-${newWorkspaceId()}`;
}

function EditorError({ message, onBack }) {
  return (
    <main className="wb wb-dashboard-shell">
      <section className="wb-dashboard-empty is-starter" role="alert">
        <h1>无法打开工作区</h1>
        <p>{message || '工作区加载失败，请返回项目列表后重试。'}</p>
        <button className="wb-primary" type="button" onClick={onBack}>
          返回项目列表
        </button>
      </section>
    </main>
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

  const dashboard = useDashboardSession();
  const [request, setRequest] = useState(null);
  const [error, setError] = useState('');
  const pendingCloudOpen = useRef(null);

  function openEditor(type, extra = {}) {
    setError('');
    setRequest({ type, key: requestKey(type), ...extra });
  }

  function openCloudProject(project) {
    const key = requestKey('cloud');
    setError('');
    return new Promise((resolve, reject) => {
      pendingCloudOpen.current = { key, resolve, reject };
      setRequest({
        type: 'cloud',
        key,
        workspaceId: project.id,
        data: project.restored,
        revision: project.revision,
        onOpened: workspaceId => {
          const pending = pendingCloudOpen.current;
          if (pending?.key !== key) return;
          pendingCloudOpen.current = null;
          try {
            project.onOpened?.(workspaceId);
            pending.resolve(workspaceId);
          } catch (error) {
            pending.reject(error);
          }
        }
      });
    });
  }

  if (error) return <EditorError message={error} onBack={() => setError('')} />;

  if (request) {
    return (
      <Suspense
        fallback={
          <p className="wb-loading" role="status">
            正在打开工作区…
          </p>
        }
      >
        <WorkbenchEditor
          request={request}
          onHome={() => {
            setRequest(null);
            void dashboard.refreshDrafts();
          }}
          onReady={request.onOpened}
          onFailure={error => {
            setRequest(null);
            setError(error?.code === 'DRAFT_OPEN_CANCELLED' ? '' : error?.message || '工作区加载失败，请稍后重试。');
            const pending = pendingCloudOpen.current;
            if (pending?.key === request.key) {
              pendingCloudOpen.current = null;
              pending.reject(error);
            }
          }}
        />
      </Suspense>
    );
  }

  return (
    <ProjectDashboard
      drafts={dashboard.drafts}
      status={dashboard.status}
      headerAction={<AccountTrigger onOpenProject={openCloudProject} />}
      importAction={
        <DraftImportTrigger
          onImported={(message, id, data) => openEditor('imported', { workspaceId: id, data, notice: message })}
        />
      }
      examples={assemblyExamples}
      onOpenExample={example => openEditor('example', { id: example.id })}
      onOpen={async id => openEditor('draft', { id })}
      onCreate={() => openEditor('new')}
      onDelete={id => dashboard.setDraftDeleted(id)}
      onRestore={id => dashboard.setDraftDeleted(id, null)}
    />
  );
}
