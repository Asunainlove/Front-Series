import { lazy, Suspense } from 'react';
import { useLocation } from 'react-router-dom';

const Workbench = lazy(() => import('../tools/asset-wizard/Workbench.jsx'));
const SharedProjectView = lazy(() => import('../tools/asset-wizard/account/SharedProjectView.jsx'));

export default function AssetWizard() {
  const { hash } = useLocation();
  const params = new URLSearchParams(hash.slice(1));
  return (
    <Suspense fallback={<p role="status">正在打开工作台…</p>}>
      {params.has('preview')
        ? <SharedProjectView key={hash} token={params.get('preview') || ''} />
        : <Workbench />}
    </Suspense>
  );
}
