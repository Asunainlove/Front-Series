import { lazy, Suspense, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  ArrowUpRight,
  CircleAlert,
  Copy,
  Monitor,
  Pencil,
  Plus,
  ScanLine,
  Smartphone,
  Tablet,
  Trash2
} from 'lucide-react';
import { DEVICES, DEVICE_QUERIES, DEVICE_RATIOS } from './deviceFrames.js';
import { rect, ROLES, uid } from './model.js';
import { bindingChoice, resolvePreview, selectionIssue } from './assemblyRuntime.js';
import { assetById, latestPlanFor, layoutFor, pageById, slotInPage } from './selectors.js';
import { PageSearchContext } from './PageSearchContext.js';
const AssemblyNode = lazy(async () => {
  const { AssetComponent, AssetMotion } = await import('./renderers.jsx');
  return {
    default: ({ match }) =>
      match.animations.reduceRight(
        (child, asset) => (
          <AssetMotion key={asset.assetId} asset={asset}>
            {child}
          </AssetMotion>
        ),
        <AssetComponent asset={match.component} />
      )
  };
});
const deviceOptions = [
  ['auto', '自动', ScanLine],
  ['desktop', '桌面', Monitor],
  ['tablet', '平板', Tablet],
  ['phone', '手机', Smartphone]
];

function watchDeviceWidth(onChange) {
  const queries = Object.values(DEVICE_QUERIES).map(query => window.matchMedia(query));
  for (const query of queries) query.addEventListener('change', onChange);
  return () => {
    for (const query of queries) query.removeEventListener('change', onChange);
  };
}

function deviceAtViewport() {
  if (window.matchMedia(DEVICE_QUERIES.phone).matches) return 'phone';
  return window.matchMedia(DEVICE_QUERIES.tablet).matches ? 'tablet' : 'desktop';
}

function previewForSlot(state, slot) {
  const preview = resolvePreview(state, slot);
  if (preview) return { slot, preview, issue: preview.previewIssue || '' };

  const plan = latestPlanFor(state, slot.id);
  if (!plan) return { slot, issue: '尚未保存组件方案' };
  if (!plan.componentAssetId) return { slot, issue: '最新方案没有选择组件' };

  const choices = new Map();
  const component = assetById(state.componentAssets, plan.componentAssetId);
  if (component) choices.set(component.assetId, bindingChoice(component, 'component', slot.role));
  for (const id of plan.animationAssetIds) {
    const asset = assetById(state.animationAssets, id);
    if (asset) choices.set(id, bindingChoice(asset, 'animation', slot.role));
  }
  return {
    slot,
    issue: selectionIssue(choices, plan.componentAssetId, plan.animationAssetIds) || '原绑定无法用于当前槽位'
  };
}

function PreviewCheck({ previews, onRepair }) {
  const missing = previews.filter(item => item.issue);
  if (!missing.length) return null;
  return (
    <section className="wb-preview-check" aria-label="预览检查">
      <header>
        <CircleAlert size={17} aria-hidden="true" />
        <h3>{missing.length} 个槽位待配置</h3>
        <span>
          {previews.length - missing.length} / {previews.length} 可预览
        </span>
      </header>
      <ul>
        {missing.map(({ slot, issue }) => (
          <li key={slot.id}>
            <div>
              <strong>{slot.name}</strong>
              <small>{issue}</small>
            </div>
            <button type="button" aria-label={`配置「${slot.name}」的绑定方案`} onClick={() => onRepair(slot.id)}>
              配置绑定 <ArrowUpRight size={14} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Bindings({ state, slot, initialPlan, repair, send, close }) {
  const binding = state.bindings[slot.id];
  const defaultName = `方案 ${(binding?.plans.length || 0) + 1}`;
  const [editId, setEditId] = useState(initialPlan?.bindingPlanId || ''),
    [name, setName] = useState(initialPlan?.name || defaultName),
    [componentId, setComp] = useState(initialPlan?.componentAssetId || ''),
    [animationIds, setAnims] = useState(initialPlan?.animationAssetIds || []);
  const choices = useMemo(
    () =>
      new Map(
        [
          ...state.componentAssets.map(asset => bindingChoice(asset, 'component', slot.role)),
          ...state.animationAssets.map(asset => bindingChoice(asset, 'animation', slot.role))
        ].map(choice => [choice.asset.assetId, choice])
      ),
    [state.componentAssets, state.animationAssets, slot.role]
  );
  const draftIssue = selectionIssue(choices, componentId, animationIds);
  const latest = binding?.plans.at(-1);
  const editedPlan = binding?.plans.find(plan => plan.bindingPlanId === editId);
  const savedVersionIsCurrent =
    editedPlan &&
    editedPlan === latest &&
    editedPlan.name === name.trim().slice(0, 120) &&
    editedPlan.componentAssetId === (componentId || null) &&
    editedPlan.animationAssetIds.length === animationIds.length &&
    editedPlan.animationAssetIds.every((id, index) => id === animationIds[index]);
  let note = componentId ? '保存后，最终装配将使用这个方案。' : '保存无组件方案后，最终装配会显示占位。';
  if (savedVersionIsCurrent) {
    note = componentId ? '方案已保存，可在最终装配查看。' : '最新方案未选择组件，最终装配会显示占位。';
  }
  if (draftIssue) note = `${draftIssue}。可替换或解除该绑定。`;
  const edit = id => {
    const plan = binding?.plans.find(x => x.bindingPlanId === id);
    setEditId(id);
    setComp(plan?.componentAssetId || '');
    setAnims(plan?.animationAssetIds || []);
    setName(plan?.name || defaultName);
  };
  return (
    <section
      className="wb-card wb-binding"
      aria-label="绑定方案"
      onKeyDown={e => {
        if (e.key === 'Escape') close();
      }}
    >
      <div className="wb-row">
        <h3>{slot.name} · 绑定方案</h3>
        <button autoFocus={!repair} onClick={close}>
          关闭
        </button>
      </div>
      <label>
        正在编辑
        <select aria-label="正在编辑" value={editId} onChange={e => edit(e.target.value)}>
          <option value="">新建方案</option>
          {binding?.plans.map(p => (
            <option key={p.bindingPlanId} value={p.bindingPlanId}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        方案名
        <input maxLength={120} value={name} onChange={e => setName(e.target.value)} />
      </label>
      <label>
        组件
        <select
          aria-label="组件"
          autoFocus={repair}
          value={componentId}
          onChange={e => {
            const id = e.target.value;
            if (!id || choices.get(id)?.ready) setComp(id);
          }}
        >
          <option value="">不链接组件</option>
          {componentId && !choices.has(componentId) && (
            <option disabled value={componentId}>
              原组件缺失
            </option>
          )}
          {state.componentAssets.map(({ assetId }) => {
            const choice = choices.get(assetId);
            if (!choice.fits && !choice.exportOnly && componentId !== assetId) return null;
            return (
              <option key={assetId} value={assetId} disabled={!choice.ready}>
                {choice.label}
              </option>
            );
          })}
        </select>
      </label>
      <fieldset>
        <legend>动效 · 按勾选顺序嵌套</legend>
        {state.animationAssets.map(({ assetId }) => {
          const choice = choices.get(assetId);
          const position = animationIds.indexOf(assetId);
          if (!choice.fits && !choice.exportOnly && position < 0) return null;
          return (
            <label key={assetId}>
              <input
                type="checkbox"
                checked={position >= 0}
                disabled={!choice.ready && position < 0}
                onChange={e => {
                  if (!e.target.checked) setAnims(animationIds.filter(id => id !== assetId));
                  else if (choice.ready) setAnims([...animationIds, assetId]);
                }}
              />
              {position >= 0 && `${position + 1}. `}
              {choice.label}
            </label>
          );
        })}
        {animationIds
          .filter(id => !choices.has(id))
          .map(id => (
            <button key={id} onClick={() => setAnims(animationIds.filter(value => value !== id))}>
              移除缺失的动效 · {id}
            </button>
          ))}
        {!state.animationAssets.length && <small>尚无已保存动效</small>}
      </fieldset>
      {!state.componentAssets.some(({ assetId }) => choices.get(assetId).ready) && (
        <small>可在「组件资产」中保存适合「{ROLES[slot.role]}」的组件。</small>
      )}
      <button
        disabled={!name.trim() || Boolean(draftIssue)}
        onClick={() => {
          if (draftIssue) return;
          const id = editId || uid();
          send({ type: 'plan', slotId: slot.id, id, name, componentId: componentId || null, animationIds });
          setEditId(id);
        }}
      >
        保存方案
      </button>
      <small className="wb-binding-preview-status" role="status">
        {note}
      </small>
    </section>
  );
}
function Board({ state, previews, device, selected, select, menu, send, final }) {
  const canvas = useRef(null),
    drag = useRef(null);
  const [draft, setDraft] = useState(null);
  const begin = (e, slot, resize) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    select(slot.id);
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: slot.id, resize, x: e.clientX, y: e.clientY, start: layoutFor(state, slot.id, device) };
  };
  const move = e => {
    const d = drag.current;
    if (!d) return;
    const { width, height } = canvas.current.getBoundingClientRect(),
      dx = ((e.clientX - d.x) * 100) / width,
      dy = ((e.clientY - d.y) * 100) / height;
    const b = d.start;
    const box = rect(d.resize ? { ...b, w: b.w + dx, h: b.h + dy } : { ...b, x: b.x + dx, y: b.y + dy });
    setDraft({ id: d.id, box });
    return box;
  };
  const end = e => {
    if (!drag.current) return;
    const box = move(e);
    if (box && Object.keys(box).some(k => box[k] !== drag.current.start[k]))
      send({ type: 'layout', slotId: drag.current.id, device, box });
    drag.current = null;
    setDraft(null);
  };
  return (
    <div
      ref={canvas}
      className={'wb-board ' + (final ? 'wb-final' : '')}
      data-device={device}
      style={{ maxWidth: DEVICES[device], aspectRatio: DEVICE_RATIOS[device] }}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={() => {
        drag.current = null;
        setDraft(null);
      }}
    >
      {!previews.length && <p className="wb-empty">{final ? '空白页面' : '空白画布 · 添加第一个语义槽位'}</p>}
      {previews.map(({ slot, preview, issue }) => {
        const b = draft?.id === slot.id ? draft.box : layoutFor(state, slot.id, device);
        const style = { left: b.x + '%', top: b.y + '%', width: b.w + '%', height: b.h + '%' };
        const previewable = !issue;
        if (final)
          return (
            <div
              className={'wb-output ' + (!previewable ? 'wb-placeholder' : '')}
              data-role={slot.role}
              style={style}
              key={slot.id}
            >
              {previewable ? (
                <Suspense fallback="装配中…">
                  <AssemblyNode match={preview} />
                </Suspense>
              ) : (
                <span className="wb-preview-placeholder-copy">
                  <b>{slot.name}</b>
                  <small>暂不可预览：{issue}</small>
                </span>
              )}
            </div>
          );
        const binding = state.bindings[slot.id];
        return (
          <div
            className={
              'wb-slot ' + (selected === slot.id ? 'wb-chosen ' : '') + (b.w <= 24 || b.h <= 12 ? 'is-compact' : '')
            }
            data-previewable={previewable}
            key={slot.id}
            style={style}
            onContextMenu={e => {
              e.preventDefault();
              menu(slot.id);
            }}
          >
            <button
              className="wb-drag"
              aria-pressed={selected === slot.id}
              aria-label={`${slot.name}，${binding?.plans.length || 0} 个保存方案，${previewable ? '已有可预览组件' : '暂无可预览组件'}`}
              onFocus={() => select(slot.id)}
              onPointerDown={e => begin(e, slot, false)}
              onClick={() => select(slot.id)}
              onKeyDown={e => {
                if (e.key === 'Enter' || (e.shiftKey && e.key === 'F10')) {
                  e.preventDefault();
                  menu(slot.id);
                }
              }}
            >
              <b>{slot.name}</b>
              <small>
                {binding?.plans.length || 0} 方案 · {previewable ? '可直接预览' : '暂无可预览组件'}
              </small>
            </button>
            <button className="wb-size" aria-label={`调整${slot.name}尺寸`} onPointerDown={e => begin(e, slot, true)}>
              ↘
            </button>
          </div>
        );
      })}
    </div>
  );
}

function SlotInspector({ page, slot, box, device, send, onSelect, onBind, bindButton }) {
  function position(next) {
    send({ type: 'layout', slotId: slot.id, device, box: { ...box, ...next } });
  }

  return (
    <section className="wb-inspector" aria-label="槽位检查器">
      <div className="wb-inspector-selection">
        <label>
          当前页槽位
          <select value={slot?.id || ''} onChange={event => onSelect(event.target.value)}>
            <option value="">选择槽位</option>
            {page.slots.map((item, index) => (
              <option key={item.id} value={item.id}>
                {index + 1}. {item.name}
              </option>
            ))}
          </select>
        </label>
        <div className="wb-inspector-coordinates">
          {['x', 'y', 'w', 'h'].map(key => (
            <label key={key}>
              {key.toUpperCase()} %
              <input
                aria-label={`${key} 百分比`}
                type="number"
                value={box?.[key] ?? ''}
                disabled={!slot}
                onChange={event => position({ [key]: Number(event.target.value) })}
              />
            </label>
          ))}
        </div>
      </div>
      <div className="wb-inspector-actions">
        <button type="button" disabled={!slot} onClick={() => position({ x: (100 - box.w) / 2 })}>
          水平居中
        </button>
        <button type="button" disabled={!slot} onClick={() => position({ y: (100 - box.h) / 2 })}>
          垂直居中
        </button>
        <button type="button" disabled={!slot} ref={bindButton} onClick={() => onBind(slot.id)}>
          绑定方案…
        </button>
        <button
          type="button"
          disabled={!slot}
          onClick={() => {
            send({ type: 'deleteSlot', pageId: page.id, slotId: slot.id });
            onSelect('');
          }}
        >
          移除槽位
        </button>
      </div>
    </section>
  );
}

export default function Canvas({ state, send, final = false, fixedDevice, onPageChange }) {
  const [pageId, setPage] = useState(state.pages[0]?.id),
    [deviceMode, setDeviceMode] = useState('auto'),
    [role, setRole] = useState('heading'),
    [slotId, select] = useState(''),
    [bindingMenu, setBindingMenu] = useState(null),
    [name, setName] = useState('');
  const viewportDevice = useSyncExternalStore(watchDeviceWidth, deviceAtViewport);
  const device = fixedDevice || (deviceMode === 'auto' ? viewportDevice : deviceMode);
  const page = pageById(state, pageId) || state.pages[0],
    slot = slotInPage(state, page?.id, slotId),
    menuSlot = slotInPage(state, page?.id, bindingMenu?.slotId);
  const box = slot && layoutFor(state, slot.id, device);
  const previews = useMemo(() => (page?.slots || []).map(item => previewForSlot(state, item)), [page, state]);
  const bindButton = useRef(null);

  function openPage(id) {
    setPage(id);
    onPageChange?.(id);
    select('');
    setBindingMenu(null);
  }
  function openBinding(id, repair = false) {
    select(id);
    setBindingMenu({ slotId: id, repair });
  }
  function selectSlot(id) {
    select(id);
    if (bindingMenu?.slotId !== id) setBindingMenu(null);
  }
  function repairBinding(id) {
    openBinding(id, true);
    send({ type: 'visit', stage: 3 });
  }
  function closeBinding() {
    setBindingMenu(null);
    bindButton.current?.focus();
  }
  const deviceControls = !fixedDevice && (
    <div className="wb-device-controls" role="group" aria-label={final ? '预览设备' : '布局设备'}>
      {deviceOptions.map(([id, label, Icon]) => (
        <button
          key={id}
          type="button"
          aria-pressed={deviceMode === id}
          title={
            id === 'auto'
              ? `随窗口宽度切换（${deviceOptions.find(option => option[0] === viewportDevice)[1]}）`
              : undefined
          }
          onClick={() => setDeviceMode(id)}
        >
          <Icon size={15} aria-hidden="true" />
          {label}
        </button>
      ))}
    </div>
  );
  const pageButtons = state.pages.map(item => (
    <button
      key={item.id}
      type="button"
      title={item.name}
      aria-pressed={page?.id === item.id}
      onClick={() => openPage(item.id)}
    >
      {item.name}
    </button>
  ));
  return (
    <>
      <div className={`wb-pages${final ? ' is-final' : ''}`}>
        <div
          className={`wb-page-list${final ? '' : ' wb-layout-pages'}`}
          role="group"
          aria-label={final ? '预览页面' : '项目页面'}
        >
          <small>页面</small>
          {final ? pageButtons : <div className="wb-layout-page-tabs">{pageButtons}</div>}
          {!final && (
            <div className="wb-page-actions">
              <label>
                页面名称
                <input
                  maxLength={120}
                  value={name}
                  placeholder={`页面 ${state.pages.length + 1}`}
                  onChange={e => setName(e.target.value)}
                />
              </label>
              <div className="wb-page-action-buttons">
                <button
                  type="button"
                  aria-label="+ 新增页面"
                  title="新增页面"
                  onClick={() => {
                    const id = uid();
                    send({ type: 'addPage', id, name: name.trim() || `页面 ${state.pages.length + 1}` });
                    openPage(id);
                    setName('');
                  }}
                >
                  <Plus size={15} aria-hidden="true" /> 新增
                </button>
                <button
                  type="button"
                  aria-label="重命名当前页"
                  title="重命名当前页"
                  disabled={!page || !name.trim()}
                  onClick={() => {
                    send({ type: 'renamePage', pageId: page.id, name });
                    setName('');
                  }}
                >
                  <Pencil size={14} aria-hidden="true" /> 重命名
                </button>
                {page && (
                  <button
                    type="button"
                    aria-label="复制当前页"
                    title="复制当前页"
                    onClick={() => {
                      const id = uid();
                      send({ type: 'duplicatePage', pageId: page.id, id, slotIds: page.slots.map(() => uid()) });
                      openPage(id);
                    }}
                  >
                    <Copy size={14} aria-hidden="true" /> 复制
                  </button>
                )}
                {page && (
                  <button
                    type="button"
                    aria-label="删除当前页"
                    title="删除当前页"
                    className="wb-page-remove"
                    onClick={() => {
                      if (window.confirm(`删除「${page.name}」及其方案？可撤销。`))
                        send({ type: 'deletePage', pageId: page.id });
                    }}
                  >
                    <Trash2 size={14} aria-hidden="true" /> 删除
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
        {final && deviceControls}
        <div className="wb-viewport">
          {!final && (
            <div className="wb-layout-tools">
              {deviceControls}
              {page && (
                <div className="wb-layout-add">
                  <select aria-label="槽位角色" value={role} onChange={e => setRole(e.target.value)}>
                    {Object.entries(ROLES).map(([id, label]) => (
                      <option value={id} key={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    aria-label="+ 添加槽位"
                    onClick={() => {
                      const id = uid();
                      send({ type: 'addSlot', pageId: page.id, id, role });
                      selectSlot(id);
                    }}
                  >
                    <Plus size={16} aria-hidden="true" /> 添加槽位
                  </button>
                </div>
              )}
            </div>
          )}
          {page ? (
            <>
              {!final && page.slots.length > 0 && (
                <SlotInspector
                  page={page}
                  slot={slot}
                  box={box}
                  device={device}
                  send={send}
                  onSelect={selectSlot}
                  onBind={openBinding}
                  bindButton={bindButton}
                />
              )}
              {!final && menuSlot && (
                <Bindings
                  key={menuSlot.id}
                  state={state}
                  slot={menuSlot}
                  repair={bindingMenu.repair}
                  initialPlan={bindingMenu.repair ? latestPlanFor(state, menuSlot.id) : undefined}
                  send={send}
                  close={closeBinding}
                />
              )}
              {final && send && <PreviewCheck previews={previews} onRepair={repairBinding} />}
              <PageSearchContext.Provider value={final ? { pages: state.pages, openPage } : null}>
                <Board
                  key={`${page.id}/${final ? 'preview' : device}`}
                  state={state}
                  previews={previews}
                  device={device}
                  final={final}
                  selected={slotId}
                  select={selectSlot}
                  menu={openBinding}
                  send={send}
                />
              </PageSearchContext.Provider>
            </>
          ) : (
            <p>先新增一个页面，再添加槽位。</p>
          )}
        </div>
      </div>
      {!final && (
        <button
          className="wb-primary"
          disabled={!page}
          onClick={() => {
            setBindingMenu(null);
            send({ type: 'continue' });
          }}
        >
          进入最终装配 →
        </button>
      )}
    </>
  );
}
