import { getAdapter, getReference, loadAdapter, normalizeAdapterProps, normalizeRegistryProps } from './catalog.js';
import { assetById, latestPlanFor, memoizeAssetCheck } from './selectors.js';
import { withAuthoredContent } from './authoredContent.js';
import { compatible, LOCAL } from './assetDomain.js';
import { sourceRecordAt, upstreamRevision } from './sources.js';
import { demoPhotos } from './workbenchMedia.js';

// Keep loaders in application code. A registry entry, snapshot, URL or prop in a project is never an import target.
// These four additional public src/content modules actually render their children inside their effect surface.
const wrappers = new Map([
  ['Animations/ElectricBorder', () => import('../../content/Animations/ElectricBorder/ElectricBorder.jsx')],
  ['Animations/GlareHover', () => import('../../content/Animations/GlareHover/GlareHover.jsx')],
  ['Animations/ShapeBlur', () => import('../../content/Animations/ShapeBlur/ShapeBlur.jsx')],
  ['Animations/CursorGrid', () => import('../../content/Animations/CursorGrid/CursorGrid.jsx')]
]);
const variants = new Set(['JS-CSS', 'TS-CSS', 'JS-TW', 'TS-TW']);
const nativeLoaders = {
  component: () => import('./Primitives.jsx').then(module => module.Primitive),
  animation: () => import('./Primitives.jsx').then(module => module.Motion)
};

// These components need structured inputs outside the editable scalar contract. With defaults alone they
// have no project content to display (or depend on remote sample photos). Keep their original export intact.
const needsItems = new Set([
  'Components/FlowingMenu',
  'Components/FlyingPosters',
  'Components/GlassIcons',
  'Components/InfiniteSpiral',
  'Components/InfiniteMenu',
  'Components/Masonry',
  'Components/StaggeredMenu',
  'Micro/FlipCard'
]);
// The photo galleries ship remote demo images. Use the workbench's bundled samples for this preview.
const photoGalleries = new Set([
  'Components/ChromaGrid',
  'Components/CircularCarousel',
  'Components/DepthCarousel',
  'Components/AccordionGallery',
  'Components/DriftWall',
  'Components/Stack'
]);
const samplePhotos = demoPhotos.map(([file, title]) => {
  const image = `${import.meta.env?.BASE_URL ?? '/'}assets/demo/${file}`;
  return { image, src: image, title, label: title, alt: title };
});
function contentIssue(id, props) {
  if (needsItems.has(id)) return '需要配好列表或面板内容，当前配方只支持标量参数';
  if (id === 'TextAnimations/TextPressure') return '当前配方依赖外部可变字体';
  if (id === 'Components/CardSwap' && !props.children?.trim()) return '请先填写卡片内容';
  if ((id === 'Micro/VoicePill' && props.reactive === 'mic') || (id === 'Components/ReflectiveCard' && props.webcam)) {
    return '当前参数需要麦克风或摄像头权限';
  }
  if (id === 'TextAnimations/CurvedLoop' && !props.marqueeText?.trim()) return '请先填写跑马灯文字';
  if (id === 'TextAnimations/FallingText' && !props.text?.trim()) return '请先填写文字';
  return null;
}
const denied = reason => ({ ready: false, reason });
const badProps = '保存的参数未通过本地配方校验';

function nativeRecipe(asset, kind) {
  const def = LOCAL[asset.sourceId];
  if (
    def.kind !== kind ||
    asset.sourceVersion !== 1 ||
    asset.sourceVariant !== 'workbench-native' ||
    asset.licenseStatus !== 'local-original' ||
    asset.previewStatus !== 'adapter-ready'
  ) {
    return denied('工作台内建资产的类型或版本不匹配');
  }
  const props = asset.props;
  if (!props || Array.isArray(props) || !Object.hasOwn(props, def.field) || Object.keys(props).length !== 1) {
    return denied(badProps);
  }
  const value = props[def.field];
  const valid =
    kind === 'animation'
      ? Number.isInteger(value) && value >= 100 && value <= 2000
      : typeof value === 'string' && value.trim().length > 0 && value.length <= 120;
  if (!valid) return denied(badProps);
  return { ready: true, props: { [def.field]: value }, implementation: 'workbench-native', load: nativeLoaders[kind] };
}

/** Resolve a saved asset without importing or mounting anything. Never use project-supplied schema or loaders. */
export function assemblyRecipe(asset, kind) {
  if (!asset) return denied('找不到绑定的资产');
  if (typeof asset.sourceId !== 'string') return denied('找不到素材来源');
  if (asset.archiveOnly) return denied('历史版本仅保留原记录，需另选当前版本');
  if (Object.hasOwn(LOCAL, asset.sourceId)) return nativeRecipe(asset, kind);

  const { sourceId, sourceVariant } = asset;
  const ref = getReference(sourceId);
  if (!ref || !variants.has(sourceVariant)) return denied('公开目录中没有此素材版本');
  const source = sourceRecordAt(sourceId, sourceVariant, asset.sourceSnapshot);
  if (
    !source ||
    source.archived ||
    asset.sourceVersion !== upstreamRevision ||
    asset.integrity !== source.integrity ||
    !source.entry ||
    asset.entry !== source.entry ||
    asset.registryId !== source.registryId ||
    asset.licenseStatus !== source.licenseStatus ||
    asset.distributionStatus !== 'registry-link'
  ) {
    return denied('来源、版本、许可或指纹与当前公开目录不匹配');
  }
  if (ref.kind !== kind || asset.kind !== kind) return denied('资产类型与绑定不匹配');
  const adapter = getAdapter(sourceId);
  const direct = Boolean(adapter && sourceVariant === 'JS-CSS');
  if (asset.previewStatus !== (direct ? 'adapter-ready' : 'installable-link'))
    return denied('资产预览记录与版本不匹配');
  if (!direct && !source.schema?.complete) return denied('此版本缺少完整的安全参数配方');
  if (kind === 'animation' && !(direct ? adapter.wraps : source.schema.wraps))
    return denied('独立动效不能包裹槽位内容');
  const wrapper = wrappers.get(sourceId);
  if (!adapter && !wrapper) return denied('此版本尚无已核验的本地实现');
  if (!asset.props || Array.isArray(asset.props) || typeof asset.props !== 'object') return denied(badProps);

  // Registry schemas are projected from matching defaults in all four source variants. A curated JS-CSS
  // editor can expose a different field set (e.g. GradientText.angle exists in the TS-TW registry schema).
  const props = direct
    ? normalizeAdapterProps(sourceId, asset.props)
    : normalizeRegistryProps(sourceId, sourceVariant, asset.props, source);
  if (!props) return denied(badProps);
  if (
    !direct &&
    source.schema.fields.some(f => f.type === 'number' && f.step === 1 && !Number.isInteger(props[f.key]))
  ) {
    return denied(badProps);
  }
  const reason = contentIssue(sourceId, props);
  if (reason) return denied(reason);
  let note = '';
  if (photoGalleries.has(sourceId)) {
    note = '使用本地示例图片';
    if (sourceId !== 'Components/Stack') props.items = samplePhotos;
  }
  return {
    ready: true,
    props: withAuthoredContent(sourceId, props),
    note,
    cardImages: sourceId === 'Components/Stack' ? samplePhotos : undefined,
    implementation: 'JS-CSS',
    load: adapter ? () => loadAdapter(sourceId) : () => wrapper().then(module => module.default)
  };
}

/** Binding eligibility is stricter than journal replay: old/export-only plans are still meaningful project data. */
export function bindingChoice(asset, kind, role) {
  const recipe = assemblyRecipe(asset, kind);
  const fits = compatible(asset, role, kind);
  const ready = recipe.ready && fits;
  const reason = recipe.reason || (!fits ? '与当前槽位角色不兼容' : '');
  const represented = ready && recipe.implementation !== asset.sourceVariant;
  let label = asset.name;
  if (represented) label += ` · ${asset.sourceVariant} 分发（${recipe.implementation} 本地预览）`;
  if (ready && recipe.note) label += ` · ${recipe.note}`;
  if (!ready) label += ` · ${recipe.ready ? reason : '仅可导出 · ' + reason}`;
  return { asset, ready, reason, label, fits, exportOnly: !recipe.ready };
}

export function selectionIssue(choices, componentId, animationIds) {
  for (const id of [componentId, ...animationIds]) {
    if (!id) continue;
    const choice = choices.get(id);
    if (!choice) return '找不到原绑定的资产';
    if (!choice.ready) return `${choice.asset.name} · ${choice.reason}`;
  }
  return '';
}

/** A blocked layer invalidates the whole slot. Never expose a partial or older match to renderers. */
const choiceForRole = (asset, role, kind) => bindingChoice(asset, kind, role);

export function previewForSlot(state, slot, check = choiceForRole) {
  const blocked = issue => ({ slot, preview: null, issue });
  const plan = latestPlanFor(state, slot.id);
  if (!plan) return blocked('尚未保存组件方案');
  if (!plan.componentAssetId) return blocked('最新方案没有选择组件');

  const component = assetById(state.componentAssets, plan.componentAssetId);
  const animations = plan.animationAssetIds.map(id => assetById(state.animationAssets, id));
  for (const [kind, assets] of [
    ['component', [component]],
    ['animation', animations]
  ]) {
    for (const asset of assets) {
      if (!asset) return blocked('找不到原绑定的资产');
      const choice = check(asset, slot.role, kind);
      if (!choice.ready) return blocked(`${asset.name}：${choice.reason}`);
    }
  }
  return { slot, preview: { component, animations }, issue: '' };
}

export function createSlotPreviewer(state) {
  const check = memoizeAssetCheck(choiceForRole);
  return slot => previewForSlot(state, slot, check);
}
