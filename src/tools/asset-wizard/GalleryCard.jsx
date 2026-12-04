import { lazy, Suspense, useState } from 'react';
import { ArrowUpRight, Bookmark, Check, Eye, Plus } from 'lucide-react';
import { getAdapter } from './catalog.js';
import { categoryNames } from './galleryCatalog.js';
import { uid } from './model.js';
import { ROLES } from './assetDomain.js';
import { sourceRecord } from './sources.js';

function PlainSurface({ children }) {
  return <div className="wb-gallery-surface">{children}</div>;
}
const SpotlightCard = lazy(() =>
  import('../../content/Components/SpotlightCard/SpotlightCard.jsx').catch(() => ({ default: PlainSurface }))
);

function defaultRoles(item) {
  if (item.kind === 'animation') return Object.keys(ROLES);
  return [{ TextAnimations: 'heading', Backgrounds: 'background', Micro: 'control' }[item.category] || 'card'];
}

export default function GalleryCard({ item, favorite, savedAssets, send, onCompare, libraryFull = false }) {
  const adapter = getAdapter(item.sourceId);
  const [variant, setVariant] = useState(item.variants.includes('JS-CSS') ? 'JS-CSS' : item.variants[0]);
  const [roles, setRoles] = useState(() => adapter?.roles ?? defaultRoles(item));
  const [notice, setNotice] = useState('');
  const [coverFailed, setCoverFailed] = useState(false);
  const record = sourceRecord(item.sourceId, variant);
  const saved = savedAssets.some(asset => asset.sourceId === item.sourceId && asset.sourceVariant === variant);
  const previewable = Boolean(adapter && variant === 'JS-CSS');
  const standalone = item.kind === 'animation' && !record?.schema?.wraps && !previewable;
  function save() {
    if (!record?.entry) return;
    if (libraryFull) {
      setNotice('素材库已达上限，请移除不再需要的资产后再保存。');
      return;
    }
    const accepted = send({
      type: 'saveReferenceAsset',
      sourceId: item.sourceId,
      name: item.name,
      id: uid(),
      variant,
      sourceVersion: record.sourceVersion,
      integrity: record.integrity,
      sourceSnapshot: record.sourceSnapshot,
      roles
    });
    setNotice(accepted === false ? '保存失败，请检查所选版本和槽位。' : '已保存 ' + record.registryId);
  }
  const poster =
    coverFailed || !item.poster ? (
      <span className="wb-poster-fallback">{item.name}</span>
    ) : (
      <img alt="" src={item.poster} loading="lazy" decoding="async" onError={() => setCoverFailed(true)} />
    );
  const content = (
    <>
      <div className="wb-cover">
        {previewable ? (
          <button
            type="button"
            className="wb-cover-hit"
            aria-label={'预览并配置 ' + item.name}
            onClick={() => onCompare(item.sourceId)}
          >
            {poster}
            <span className="wb-cover-cta">
              <Eye size={15} /> 实时试用
            </span>
          </button>
        ) : (
          <div className="wb-cover-static">{poster}</div>
        )}
        <button
          type="button"
          className="wb-bookmark"
          aria-pressed={favorite}
          aria-label={(favorite ? '取消收藏 ' : '收藏 ') + item.name}
          title={favorite ? '取消收藏' : '收藏'}
          onClick={() => send({ type: 'reference', sourceId: item.sourceId })}
        >
          <Bookmark size={17} fill={favorite ? 'currentColor' : 'none'} />
        </button>
      </div>
      <div className="wb-tile-body">
        <div className="wb-tile-caption">
          <span>{categoryNames[item.category] || item.category}</span>
          <span className={previewable ? 'wb-live' : ''}>{previewable ? '可交互' : '链接资产'}</span>
        </div>
        <h4>{item.name}</h4>
        <details className="wb-tile-details">
          <summary>版本和配置</summary>
          <p>{item.description}</p>
          <code>{record?.registryId}</code>
          <label>
            分发版本
            <select
              value={variant}
              onChange={e => {
                setVariant(e.target.value);
                setNotice('');
              }}
            >
              {item.variants.map(v => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          {standalone ? (
            <small>独立动效，可保存到素材库供目标项目使用。</small>
          ) : (
            <fieldset>
              <legend>语义槽位</legend>
              {Object.entries(ROLES).map(([role, label]) => (
                <label key={role}>
                  <input
                    type="checkbox"
                    checked={roles.includes(role)}
                    disabled={Boolean(adapter)}
                    onChange={e => {
                      const checked = e.target.checked;
                      setRoles(current => (checked ? [...current, role] : current.filter(value => value !== role)));
                    }}
                  />
                  {label}
                </label>
              ))}
            </fieldset>
          )}
          {record?.schema?.fields?.length > 0 && (
            <small>
              {record.schema.fields.length} 个已识别属性{record.schema.complete ? '' : '，复杂配置参见官方文档'}
            </small>
          )}
          <a href={item.docsUrl} target="_blank" rel="noreferrer">
            官方文档 <ArrowUpRight size={12} />
          </a>
        </details>
        <button className="wb-save-tile" type="button" disabled={!record?.entry || libraryFull} onClick={save}>
          {saved ? <Check size={15} /> : <Plus size={15} />}
          {saved ? '另存一份' : '保存资产'}
        </button>
        <small role="status" className="wb-tile-notice">
          {notice || (libraryFull ? '素材库已满；移除一项未使用资产后可继续保存。' : '')}
        </small>
      </div>
    </>
  );
  return (
    <article className="wb-gallery-card" aria-label={item.name} data-source={item.sourceId}>
      <Suspense fallback={<PlainSurface>{content}</PlainSurface>}>
        <SpotlightCard
          className="wb-gallery-surface"
          spotlightColor="#bfe89a"
          intensity={0.13}
          proximity={0}
          flare={false}
        >
          {content}
        </SpotlightCard>
      </Suspense>
    </article>
  );
}
