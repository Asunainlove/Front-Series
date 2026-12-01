import { getAdapter, getReference, loadAdapter, normalizeAdapterProps, normalizeRegistryProps } from './catalog.js';
import { LOCAL, compatible, resolve } from './model.js';
import { sourceRecordAt, upstreamRevision } from './sources.js';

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
const samplePhotos = [
  ['day-landscape', '日间风景'],
  ['night-sky', '夜空'],
  ['day-portrait', '日间人像']
].map(([file, title]) => {
  const image = `${import.meta.env?.BASE_URL ?? '/'}assets/demo/${file}.webp`;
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
  // Both take React element children or an items collection. Deliver the saved plain text through
  // the collection instead of letting their element-only filter discard it and show demo cards.
  if (sourceId === 'Components/CardSwap') props.items = [{ title: props.children }];
  if (sourceId === 'Components/Folder') props.items = [props.children];
  if (photoGalleries.has(sourceId)) {
    note = '使用本地示例图片';
    if (sourceId !== 'Components/Stack') props.items = samplePhotos;
  }
  return {
    ready: true,
    props,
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

/** Return the latest saved slot plan only when every layer is safe to mount locally. */
export function resolvePreview(state, slot) {
  const match = resolve(state, slot);
  if (!match) return null;
  const componentRecipe = assemblyRecipe(match.component, 'component');
  if (!componentRecipe.ready) {
    const reason = componentRecipe.reason || '组件配方无法在本地预览';
    return { ...match, previewIssue: match.component.name + '：' + reason };
  }
  for (const asset of match.animations) {
    const recipe = assemblyRecipe(asset, 'animation');
    if (!recipe.ready) return { ...match, previewIssue: asset.name + '：' + (recipe.reason || '动效配方无法在本地预览') };
  }
  return match;
}
