import { useState } from 'react';
import { componentMetadata } from '../../constants/Information.js';
import { uid } from './model.js';
import { LOCAL, ROLES } from './assetDomain.js';
import { getAdapter, getReference } from './catalog.js';
import { sourceRecord } from './sources.js';
import { LoadedAsset, PreviewBoundary } from './previewRenderers.jsx';
import useAssetModule from './useAssetModule.js';
import { compareAsset } from './migration.js';

function definition(id, variant = 'JS-CSS') {
  const adapter = getAdapter(id);
  if (adapter && variant === 'JS-CSS') return adapter;
  const local = LOCAL[id];
  if (local) {
    const isMotion = local.kind === 'animation';
    return {
      name: local.label,
      description: '工作台自带的基础实现。',
      kind: local.kind,
      defaultProps: { [local.field]: local.initial },
      fields: [
        {
          key: local.field,
          label: isMotion ? '时长（毫秒）' : local.field,
          type: isMotion ? 'number' : 'text',
          min: 100,
          max: 2000,
          step: 1
        }
      ]
    };
  }
  const source = sourceRecord(id, variant),
    reference = getReference(id);
  const fields = source?.schema?.fields || [];
  return {
    name: reference?.name || id,
    description: source?.schema?.complete
      ? '已核验的基础参数可在此修改；该版本没有工作台实时预览。'
      : '此版本没有完整的安全参数 schema，保留为固定 registry 链接资产。',
    kind: reference?.kind || 'component',
    fields,
    defaultProps: Object.fromEntries(fields.map(field => [field.key, field.initial]))
  };
}
function Field({ field: f, value, change }) {
  if (f.type === 'boolean')
    return (
      <label className="wb-check">
        <input type="checkbox" checked={value} onChange={e => change(e.target.checked)} />
        {f.label}
      </label>
    );
  if (f.type === 'select')
    return (
      <label>
        {f.label}
        <select value={value} onChange={e => change(e.target.value)}>
          {f.options.map(v => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
    );
  if (f.type === 'palette')
    return (
      <fieldset className="wb-swatches">
        <legend>{f.label}</legend>
        {value.map((v, i) => (
          <input
            key={i}
            type="color"
            aria-label={f.label + ' ' + (i + 1)}
            value={v}
            onChange={e => change(value.map((old, j) => (i === j ? e.target.value : old)))}
          />
        ))}
      </fieldset>
    );
  return (
    <label>
      {f.label}
      <input
        type={f.type}
        min={f.min}
        max={f.max}
        step={f.step}
        maxLength={240}
        required={f.type === 'number'}
        value={value}
        onChange={e => change(f.type === 'number' && e.target.value !== '' ? Number(e.target.value) : e.target.value)}
      />
    </label>
  );
}
export function AssetEditor({ id, asset, mod, send, close, onCompareCurrent, libraryFull = false }) {
  const variant = asset?.sourceVariant || 'JS-CSS';
  const candidateAdapter = getAdapter(id);
  const adapter = variant === 'JS-CSS' && (!asset || asset.previewStatus === 'adapter-ready') ? candidateAdapter : null;
  const linkOnly = asset?.previewStatus === 'installable-link';
  const def = definition(id, variant);
  const description = def.description ?? componentMetadata[id]?.description;
  const [name, setName] = useState(asset?.name || def.name),
    [props, setProps] = useState(asset?.props || def.defaultProps),
    [take, setTake] = useState(0),
    [failed, setFailed] = useState(false),
    [notice, setNotice] = useState('');
  const [roles, setRoles] = useState(asset?.roles || adapter?.roles || []);
  const current = { sourceId: id, props: { ...adapter?.fixed, ...props } };
  const rec = asset?.registryId ? asset : sourceRecord(id);
  const registryChanges = asset?.archiveOnly ? compareAsset(asset) : [];
  const save = e => {
    e.preventDefault();
    const accepted = send({
      type: asset ? 'editAsset' : 'saveAsset',
      id: asset?.assetId || uid(),
      sourceId: id,
      name,
      roles,
      props: current.props,
      ...(rec
        ? {
            variant: rec.sourceVariant,
            sourceVersion: rec.sourceVersion,
            integrity: rec.integrity,
            sourceSnapshot: rec.sourceSnapshot
          }
        : {})
    });
    if (accepted === false) {
      setNotice(
        libraryFull && !asset
          ? '素材库已达上限，请移除不再需要的资产后再保存。'
          : '无法保存：请检查参数、版本或已绑定的角色。'
      );
      return;
    }
    setNotice(asset ? '已更新，现有绑定使用新参数。' : '已加入资产库，可继续修改或另存一份。');
    if (asset) close();
  };
  return (
    <article className="wb-card wb-candidate">
      <header>
        <small>{rec ? 'REACT BITS · ' + rec.sourceVariant : 'WORKBENCH · 本地'}</small>
        <h3>{asset ? '编辑 ' + asset.name : def.name}</h3>
      </header>
      {!linkOnly && (
        <div className={'wb-sample ' + (adapter?.roles[0] === 'background' ? 'wb-scenery' : '')}>
          <PreviewBoundary key={id + ':' + take + ':' + mod.attempt} onFailure={() => setFailed(true)}>
            <LoadedAsset Component={mod.Component} asset={current}>
              {def.kind === 'animation' ? <strong>移动或点击试试</strong> : undefined}
            </LoadedAsset>
          </PreviewBoundary>
        </div>
      )}
      {!linkOnly && <p>{description}</p>}
      {linkOnly && <p className="wb-link-note">{asset?.archiveOnly ? '这是保留的旧 registry 版本；工作台不会加载或执行历史上游代码。' : description + ' · 安装后才会运行上游组件；链接不嵌入工作台执行。'}</p>}
      {linkOnly && !adapter && !asset?.archiveOnly && (
        <fieldset>
          <legend>可绑定的语义槽位</legend>
          {Object.entries(ROLES).map(([role, title]) => (
            <label key={role}>
              <input
                type="checkbox"
                checked={roles.includes(role)}
                onChange={e => setRoles(old => (e.target.checked ? [...old, role] : old.filter(v => v !== role)))}
              />
              {title}
            </label>
          ))}
        </fieldset>
      )}
      {!linkOnly && (failed || def.kind === 'animation') && (
        <button
          type="button"
          onClick={() => {
            setFailed(false);
            setTake(n => n + 1);
          }}
        >
          {failed ? '重试预览' : '重播动效'}
        </button>
      )}
      {asset?.archiveOnly ? (
        <section className="wb-migration" aria-label="当前 registry 版本差异">
          <h4>当前公开版本差异</h4>
          {registryChanges.length ? (
            <pre className="wb-diff">
              {registryChanges.map(change => change.item + ' · ' + JSON.stringify(change.from) + ' → ' + JSON.stringify(change.to)).join('\n')}
            </pre>
          ) : (
            <p>当前目录未发现可报告的差异；此资产仍按历史快照保留。</p>
          )}
          <p>原资产保持只读。查看公开目录中的当前版本后，可另存新资产并重新绑定；如需追溯项目文件，请查看下方 Git 历史差异。</p>
          <div className="wb-row">
            {onCompareCurrent ? (
              <button type="button" className="wb-primary" onClick={onCompareCurrent}>
                查看当前版本并另存
              </button>
            ) : (
              <span role="status">当前公开目录中没有匹配条目；历史资产保持只读。</span>
            )}
            {close && <button type="button" onClick={close}>关闭</button>}
          </div>
        </section>
      ) : (
      <form className="wb-props-form" onSubmit={save}>
        <label>
          资产名称
          <input value={name} required maxLength={120} onChange={e => setName(e.target.value)} />
        </label>
        <div className="wb-field-grid">
          {def.fields.map(f => (
            <Field
              key={f.key}
              field={f}
              value={props[f.key] ?? f.initial}
              change={v => setProps(p => ({ ...p, [f.key]: v }))}
            />
          ))}
        </div>
        {linkOnly && !def.fields.length && (
          <small>此版本无可安全自动编辑的标量参数；可修改名称并保留固定版本链接。</small>
        )}
        <div className="wb-row">
          <button
            className="wb-primary"
            disabled={
              (libraryFull && !asset) ||
              failed ||
              !name.trim() ||
              def.fields.some(
                f =>
                  (f.type === 'number' && typeof props[f.key] !== 'number') ||
                  (Object.hasOwn(LOCAL, id) && f.type === 'text' && !String(props[f.key]).trim())
              )
            }
          >
            {asset ? '应用修改' : '保存为独立资产'}
          </button>
          {close && (
            <button type="button" onClick={close}>
              取消
            </button>
          )}
          {rec && (
            <a href={rec.docsUrl} target="_blank" rel="noreferrer">
              官方文档 ↗
            </a>
          )}
        </div>
        {!asset && libraryFull && <small>素材库已满；移除一项未使用资产后可继续保存。</small>}
        <small role="status">{notice}</small>
      </form>
      )}
    </article>
  );
}
export function SavedEditor({ asset, send, close, onCompareCurrent, libraryFull = false }) {
  const linkOnly = asset.previewStatus === 'installable-link';
  const mod = useAssetModule(linkOnly ? null : asset.sourceId);
  if (!linkOnly && mod.status !== 'ready')
    return (
      <div role="status">
        {mod.status === 'error' ? <button onClick={mod.retry}>重试预览</button> : '加载资产…'}{' '}
        <button onClick={close}>关闭</button>
      </div>
    );
  return (
    <AssetEditor
      id={asset.sourceId}
      asset={asset}
      mod={mod}
      send={send}
      close={close}
      onCompareCurrent={onCompareCurrent}
      libraryFull={libraryFull}
    />
  );
}
