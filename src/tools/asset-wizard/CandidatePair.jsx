import { useEffect, useState } from 'react';
import useAssetModule from './useAssetModule.js';
import { getAdapter } from './catalog.js';
import { LOCAL } from './assetDomain.js';
import { AssetEditor } from './AssetEditor.jsx';

export default function CandidatePair({ ids, send, libraryFull = false }) {
  const mods = [useAssetModule(ids[0]), useAssetModule(ids[1])];
  const [skips, setSkips] = useState([]);
  const waiting = ids.some((id, i) => !skips.includes(id) && mods[i].status === 'loading');
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!waiting) setShown(true);
  }, [waiting]);
  return (
    <div className="wb-pair">
      {ids.map((id, i) => {
        const mod = mods[i];
        if ((shown || !waiting) && mod.status === 'ready' && !skips.includes(id))
          return <AssetEditor key={id} id={id} mod={mod} send={send} libraryFull={libraryFull} />;
        return (
          <article key={id} className="wb-card">
            <small>候选 {i + 1}</small>
            <h3>{getAdapter(id)?.name ?? LOCAL[id]?.label}</h3>
            <p role="status">
              {skips.includes(id)
                ? '已跳过'
                : mod.status === 'error'
                  ? '此候选未能加载'
                  : mod.status === 'ready'
                    ? '已就绪，等待同组候选'
                    : '正在加载…'}
            </p>
            {!skips.includes(id) && mod.status !== 'ready' && (
              <button onClick={() => setSkips([...skips, id])}>跳过此候选</button>
            )}
            {(skips.includes(id) || mod.status === 'error') && (
              <button
                onClick={() => {
                  setSkips(skips.filter(x => x !== id));
                  mod.retry();
                }}
              >
                单独重试
              </button>
            )}
          </article>
        );
      })}
    </div>
  );
}
