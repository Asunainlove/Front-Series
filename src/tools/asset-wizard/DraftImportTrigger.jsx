import { lazy, Suspense, useState } from 'react';
import { FileUp } from 'lucide-react';

const DraftRecovery = lazy(() => import('./DraftRecovery.jsx'));

export default function DraftImportTrigger({ onImported }) {
  const [requested, setRequested] = useState(false);
  function close() {
    setRequested(false);
  }
  return (
    <>
      <button
        className="wb-import-trigger wb-with-icon"
        type="button"
        aria-haspopup="dialog"
        onClick={() => setRequested(true)}
      >
        <FileUp size={16} aria-hidden="true" /> 导入项目
      </button>
      {requested && (
        <Suspense
          fallback={
            <dialog className="wb-import-dialog" open aria-labelledby="wb-import-loading-title">
              <p id="wb-import-loading-title" role="status">正在载入导入模块…</p>
            </dialog>
          }
        >
          <DraftRecovery
            asDialog
            hideTrigger
            openOnMount
            onDialogClose={close}
            onImported={(...args) => {
              close();
              onImported?.(...args);
            }}
          />
        </Suspense>
      )}
    </>
  );
}
