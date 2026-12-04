import { useEffect, useRef, useState } from 'react';
import { getAssets, MAX_LIBRARY_ASSETS } from './model.js';
import { LOCAL } from './assetDomain.js';
import { getAdapters, getReference, warmCandidates } from './catalog.js';
import { sourceRecord } from './sources.js';
import ReferenceGallery from './ReferenceGallery.jsx';
import CandidatePair from './CandidatePair.jsx';
import { SavedEditor } from './AssetEditor.jsx';

const SAVED_ASSET_PAGE_SIZE = 48;

export default function Candidates({ state, send }) {
  const kind = state.stage === 1 ? 'component' : 'animation';
  const assets = getAssets(state, kind);
  const libraryCount = state.componentAssets.length + state.animationAssets.length;
  const libraryFull = libraryCount >= MAX_LIBRARY_ASSETS;
  const legacy = state.schemaVersion === 1;
  const nativeIds = Object.keys(LOCAL).filter(id => LOCAL[id].kind === kind);
  const ids = legacy
    ? nativeIds
    : [...getAdapters(kind).map(a => a.sourceId), ...nativeIds];
  const [pair, setPair] = useState(0);
  const [editing, setEditing] = useState(null);
  const [savedPage, setSavedPage] = useState(0);
  const [focusSourceId, setFocusSourceId] = useState('');
  const [open, setOpen] = useState(legacy);
  const summary = useRef(null);
  const activeEditor = assets.find(asset => asset.assetId === editing);
  const savedPageCount = Math.ceil(assets.length / SAVED_ASSET_PAGE_SIZE);
  const currentSavedPage = Math.min(savedPage, Math.max(0, savedPageCount - 1));
  const visibleAssets = assets.slice(
    currentSavedPage * SAVED_ASSET_PAGE_SIZE,
    (currentSavedPage + 1) * SAVED_ASSET_PAGE_SIZE
  );
  const canCompareCurrent = activeEditor && getReference(activeEditor.sourceId)?.kind === kind &&
    sourceRecord(activeEditor.sourceId, activeEditor.sourceVariant);
  const referenced = new Set(
    Object.values(state.bindings).flatMap(binding =>
      binding.plans.flatMap(plan => [plan.componentAssetId, ...plan.animationAssetIds])
    )
  );

  useEffect(() => {
    if (open && !legacy && !activeEditor) void warmCandidates(kind, pair + 2);
  }, [kind, pair, open, legacy, activeEditor]);
  function openCompare(sourceId) {
    const index = ids.indexOf(sourceId);
    if (index < 0) return;
    setFocusSourceId('');
    setPair(index - (index % 2));
    setEditing(null);
    setOpen(true);
    summary.current?.focus();
  }
  function edit(id) {
    setOpen(false);
    setEditing(id);
  }

  return (
    <>
      {libraryFull && (
        <p className="wb-import-notice" role="status">
          素材库已达到 {MAX_LIBRARY_ASSETS.toLocaleString('zh-CN')} 项上限。现有资产仍可编辑；移除不再需要的资产后即可继续添加。
        </p>
      )}
      {!legacy && (
        <ReferenceGallery
          kind={kind}
          assets={assets}
          favorites={state.candidateSessions[kind]}
          send={send}
          onCompare={openCompare}
          focusSourceId={focusSourceId}
          libraryFull={libraryFull}
        />
      )}
      {!legacy && kind === 'component' && (
        <div className="wb-quick-forms" role="group" aria-label="表单候选">
          <span>表单组件</span>
          <button type="button" onClick={() => openCompare('local/search')}>试用搜索框</button>
          <button type="button" onClick={() => openCompare('local/subscribe')}>试用订阅表单</button>
        </div>
      )}
      <details
        className="wb-compare"
        open={open}
        onToggle={event => {
          const next = event.currentTarget.open;
          setOpen(next);
          if (next) setEditing(null);
        }}
      >
        <summary ref={summary}>
          双候选参数对比{' '}
          <small>
            {ids.length} 个可试用{kind === 'component' ? '组件' : '动效'}
          </small>
        </summary>
        {open && !activeEditor && (
          <>
            <CandidatePair key={pair} ids={ids.slice(pair, pair + 2)} send={send} libraryFull={libraryFull} />
            <div className="wb-row wb-pagination">
              <button disabled={!pair} onClick={() => setPair(pair - 2)}>
                上一组候选
              </button>
              <span>
                {pair + 1}–{Math.min(pair + 2, ids.length)} / {ids.length}
              </span>
              <button disabled={pair + 2 >= ids.length} onClick={() => setPair(pair + 2)}>
                下一组候选
              </button>
            </div>
          </>
        )}
      </details>
      <section className="wb-saved" aria-label="已保存资产">
        <h3>已保存资产 · {assets.length}</h3>
        {!assets.length && (
          <p>{legacy ? '保存一个候选，或直接跳过此阶段。' : '在画廊中保存资产，或直接跳过此阶段。'}</p>
        )}
        <ul className="wb-asset-list">
          {visibleAssets.map(asset => (
            <li key={asset.assetId}>
              <div>
                <strong>{asset.name}</strong>
                <small>
                  {asset.registryId || asset.sourceId} ·{' '}
                  {asset.previewStatus === 'installable-link' ? '官方链接' : '可实时预览'}
                </small>
              </div>
              <div className="wb-row">
                <button onClick={() => edit(asset.assetId)}>编辑</button>
                <button
                  disabled={referenced.has(asset.assetId)}
                  onClick={() => send({ type: 'deleteAsset', id: asset.assetId })}
                >
                  {referenced.has(asset.assetId) ? '方案引用中' : '移除'}
                </button>
              </div>
            </li>
          ))}
        </ul>
        {savedPageCount > 1 && (
          <nav className="wb-row wb-pagination" aria-label="已保存资产分页">
            <button type="button" disabled={!currentSavedPage} onClick={() => setSavedPage(currentSavedPage - 1)}>
              上一页
            </button>
            <span>
              {currentSavedPage + 1} / {savedPageCount} · 共 {assets.length} 项
            </span>
            <button
              type="button"
              disabled={currentSavedPage + 1 >= savedPageCount}
              onClick={() => setSavedPage(currentSavedPage + 1)}
            >
              下一页
            </button>
          </nav>
        )}
        {activeEditor && (
          <SavedEditor
            key={editing}
            asset={activeEditor}
            send={send}
            libraryFull={libraryFull}
            close={() => setEditing(null)}
            onCompareCurrent={canCompareCurrent ? () => {
              setEditing(null);
              setFocusSourceId(activeEditor.sourceId);
            } : undefined}
          />
        )}
      </section>
      <button className="wb-primary" onClick={() => send({ type: 'continue', skip: !assets.length })}>
        {assets.length ? '完成资产选择' : '明确跳过此阶段'} →
      </button>
    </>
  );
}
