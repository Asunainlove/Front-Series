import { lazy, Suspense, useState } from 'react';
import { UserRound } from 'lucide-react';
import './account-trigger.css';

const AccountPanel = lazy(() => import('./AccountPanel.jsx'));

export default function AccountTrigger({ currentProject, onOpenProject }) {
  const [requested, setRequested] = useState(false);
  const [open, setOpen] = useState(false);

  function showAccount() {
    setRequested(true);
    setOpen(true);
  }

  return (
    <div className="fs-account">
      <button className="fs-account-trigger" type="button" aria-haspopup="dialog" onClick={showAccount}>
        <UserRound size={16} aria-hidden="true" />
        <span>账号与云端</span>
      </button>
      {requested && (
        <Suspense
          fallback={
            <dialog className="fs-account-dialog fs-account-dialog-loading" open aria-label="账号与云端项目">
              <div role="status">正在载入账号模块…</div>
            </dialog>
          }
        >
          <AccountPanel
            currentProject={currentProject}
            onOpenProject={onOpenProject}
            open={open}
            onClose={() => setOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
