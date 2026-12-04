import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { assemblyRecipe, bindingChoice, previewForSlot, selectionIssue } from './assemblyRuntime.js';
import { getAdapter, makeRegistryAsset, references } from './catalog.js';
import { initial, resolve, restore, update } from './model.js';
import { sourceRecord } from './sources.js';

const gradient = 'TextAnimations/GradientText';
const registryAsset = (id, variant = 'TS-TW', props = {}, roles = ['heading']) => ({
  ...makeRegistryAsset(id, variant, props),
  assetId: 'id-fixture',
  name: id.split('/')[1],
  roles
});

// The lock identifies the *distribution* variant. Verify the installed src/content implementation AND
// the selected local variant against the checked-in registry bytes, including the CSS, before counting coverage.
test('all eligible registry variants have matching local files for both their advertised and preview versions', () => {
  const folders = { 'JS-CSS': 'content', 'TS-CSS': 'ts-default', 'JS-TW': 'tailwind', 'TS-TW': 'ts-tailwind' };
  const verified = new Set();
  function verify(id, variant) {
    const record = sourceRecord(id, variant);
    if (verified.has(record.registryId)) return;
    const read = relative => readFileSync(new URL(relative, import.meta.url), 'utf8');
    const item = JSON.parse(read(`../../../public/r/${record.registryId}.json`));
    const files = item.files.map(({ path, content }) => {
      const local = read(`../../${folders[variant]}/${id}/${path.split('/').at(-1)}`).replaceAll('\r\n', '\n');
      assert.equal(local === content.replaceAll('\r\n', '\n'), true, `${record.registryId} / ${path}`);
      return [path, local];
    });
    assert.equal(createHash('sha256').update(JSON.stringify(files)).digest('hex'), record.integrity, record.registryId);
    assert.ok(files.some(([path]) => path === record.entry));
    verified.add(record.registryId);
  }
  for (const ref of references) {
    for (const variant of ref.variants) {
      const recipe = assemblyRecipe(registryAsset(ref.sourceId, variant), ref.kind);
      if (!recipe.ready) continue;
      verify(ref.sourceId, variant);
      verify(ref.sourceId, recipe.implementation);
      assert.equal(typeof recipe.load, 'function');
    }
  }
  assert.ok(verified.has('GradientText-TS-TW'));
  assert.ok(verified.has('GlareHover-JS-CSS'));
});

test('all GradientText variants use their own parameter contract and explicitly identify the renderer', () => {
  for (const variant of ['JS-CSS', 'TS-CSS', 'JS-TW', 'TS-TW']) {
    const direct = variant === 'JS-CSS';
    const props = direct
      ? { children: '工作台', colors: ['#ff00ff', '#00ffff'] }
      : { children: '工作台', angle: 135, yoyo: false, borderWidth: 3.5 };
    const asset = registryAsset(gradient, variant, props);
    const recipe = assemblyRecipe(asset, 'component');
    assert.ok(recipe.ready);
    assert.deepEqual(recipe.props, asset.props);
    assert.equal(recipe.implementation, 'JS-CSS');
    assert.equal(bindingChoice(asset, 'component', 'heading').ready, true);
    if (!direct)
      assert.match(
        bindingChoice(asset, 'component', 'heading').label,
        new RegExp(`${variant} 分发（JS-CSS 本地预览）`)
      );
    assert.equal(bindingChoice(asset, 'component', 'search').ready, false);
    assert.equal(assemblyRecipe(asset, 'animation').ready, false);
  }
});

test('registry-only wrappers accept validated parameters and children in every complete variant', () => {
  for (const name of ['GlareHover', 'ElectricBorder', 'ShapeBlur', 'CursorGrid']) {
    const id = 'Animations/' + name;
    assert.equal(getAdapter(id), undefined);
    for (const variant of ['JS-CSS', 'TS-CSS', 'JS-TW', 'TS-TW']) {
      const asset = registryAsset(id, variant);
      assert.equal(assemblyRecipe(asset, 'animation').ready, true, id + variant);
      assert.equal(bindingChoice(asset, 'animation', 'heading').ready, true);
    }
  }
  const nonWrapper = registryAsset('Animations/BlobCursor');
  assert.match(assemblyRecipe(nonWrapper, 'animation').reason, /不能包裹/);
  const incomplete = registryAsset('Animations/ScrollExpand');
  assert.match(assemblyRecipe(incomplete, 'animation').reason, /缺少完整/);
});

test('final preview renders local assets and returns reasons for registry-only assets', () => {
  const sourceId = 'TextAnimations/CircularText';
  const source = sourceRecord(sourceId, 'JS-CSS');
  let state = initial();
  for (const action of [
    { type: 'start', name: 'preview', projectType: '作品集' },
    {
      type: 'saveReferenceAsset',
      id: 'id-preview',
      sourceId,
      name: 'Circular Text',
      variant: 'JS-CSS',
      sourceVersion: source.sourceVersion,
      integrity: source.integrity,
      sourceSnapshot: source.sourceSnapshot,
      roles: ['heading']
    },
    { type: 'continue' },
    { type: 'continue', skip: true },
    { type: 'addPage', id: 'id-preview-page', name: 'Preview' },
    { type: 'addSlot', id: 'id-preview-slot', pageId: 'id-preview-page', role: 'heading' },
    {
      type: 'plan',
      slotId: 'id-preview-slot',
      id: 'id-preview-plan',
      name: 'Missing schema',
      componentId: 'id-preview',
      animationIds: []
    }
  ])
    state = update(state, action);
  assert.ok(resolve(state, state.pages[0].slots[0]));
  const incomplete = previewForSlot(state, state.pages[0].slots[0]);
  assert.equal(incomplete.preview, null);
  assert.match(incomplete.issue, /缺少完整的安全参数配方/);
  const noLocalSupport = {
    ...state,
    componentAssets: [{ ...state.componentAssets[0], previewStatus: 'not-supported' }]
  };
  const unsupported = previewForSlot(noLocalSupport, state.pages[0].slots[0]);
  assert.equal(unsupported.preview, null);
  assert.match(unsupported.issue, /预览记录与版本不匹配/);
  const unsupportedChoice = bindingChoice(noLocalSupport.componentAssets[0], 'component', 'heading');
  assert.match(
    selectionIssue(new Map([[unsupportedChoice.asset.assetId, unsupportedChoice]]), 'id-preview', []),
    /预览记录与版本不匹配/
  );
});

test('assembly rejects unverified identity, malformed props and capability requests before loading a module', () => {
  const asset = registryAsset(gradient);
  const record = sourceRecord(gradient, 'TS-TW');
  const bad = [
    { sourceId: 'unknown/GradientText' },
    { sourceVariant: 'JS-TW' },
    { sourceVersion: '0'.repeat(40) },
    { integrity: '0'.repeat(64) },
    { registryId: 'GradientText-Pro' },
    { entry: '../outside.jsx' },
    { licenseStatus: 'unknown' },
    { sourceSnapshot: { ...record.sourceSnapshot, dependencies: ['other@2'] } },
    { archiveOnly: true },
    { previewStatus: 'adapter-ready' },
    { kind: 'animation' },
    { props: null },
    { props: { ...asset.props, angle: -1 } },
    { props: { ...asset.props, children: {} } },
    { props: { ...asset.props, onClick: 'untrusted' } },
    { props: { ...asset.props, style: { color: 'red' } } },
    {
      props: { ...asset.props, src: 'https://invalid.example/file' },
      schema: { complete: true, fields: [{ key: 'src' }] }
    }
  ];
  for (const overrides of bad) {
    assert.equal(assemblyRecipe({ ...asset, ...overrides }, 'component').ready, false, JSON.stringify(overrides));
  }
  const fixed = registryAsset('Animations/FadeContent', 'JS-CSS');
  assert.deepEqual(assemblyRecipe(fixed, 'animation').props, fixed.props);
  assert.equal(assemblyRecipe({ ...fixed, props: { ...fixed.props, trigger: 'click' } }, 'animation').ready, false);
  const microphone = registryAsset('Micro/VoicePill', 'TS-TW', { reactive: 'mic' });
  assert.equal(assemblyRecipe(microphone, 'component').ready, false);
  assert.equal(assemblyRecipe(registryAsset('Micro/VoicePill'), 'component').ready, true);
  const camera = registryAsset('Components/ReflectiveCard', 'JS-CSS', { webcam: true });
  assert.match(assemblyRecipe(camera, 'component').reason, /摄像头/);
  const noData = registryAsset('Components/Masonry');
  assert.match(assemblyRecipe(noData, 'component').reason, /需要配好列表/);
});

test('native primitives keep their fixed source identity, role and scalar bounds', () => {
  const asset = {
    sourceId: 'local/search',
    sourceVariant: 'workbench-native',
    sourceVersion: 1,
    licenseStatus: 'local-original',
    previewStatus: 'adapter-ready',
    props: { placeholder: '查找书目' }
  };
  assert.deepEqual(assemblyRecipe(asset, 'component').props, { placeholder: '查找书目' });
  assert.equal(bindingChoice(asset, 'component', 'heading').ready, false);
  assert.equal(assemblyRecipe({ ...asset, sourceVariant: 'TS-TW' }, 'component').ready, false);
  assert.equal(assemblyRecipe({ ...asset, props: { ...asset.props, href: '/file' } }, 'component').ready, false);
  const motion = { ...asset, sourceId: 'local/rise', props: { durationMs: 201 } };
  assert.deepEqual(assemblyRecipe(motion, 'animation').props, motion.props);
  assert.equal(assemblyRecipe({ ...motion, props: { durationMs: 2001 } }, 'animation').ready, false);
});

test('an old saved plan with an export-only motion replays intact and can be explicitly repaired', () => {
  const slotId = 'id-slot',
    pageId = 'id-page',
    componentId = 'id-title',
    animationId = 'id-old',
    planId = 'id-plan';
  const journal = [
    { type: 'start', name: '装配', projectType: '作品集' },
    { type: 'saveReferenceAsset', id: componentId, sourceId: gradient, name: '渐变标题', variant: 'TS-TW' },
    { type: 'continue' },
    {
      type: 'saveReferenceAsset',
      id: animationId,
      sourceId: 'Animations/ScrollExpand',
      name: '旧动效',
      variant: 'JS-CSS'
    },
    { type: 'continue' },
    { type: 'addPage', id: pageId, name: '首页' },
    { type: 'addSlot', id: slotId, pageId, role: 'heading' },
    { type: 'plan', id: planId, slotId, name: '原绑定', componentId, animationIds: [animationId] },
    { type: 'activate', slotId, id: planId }
  ];
  const recovered = restore(JSON.stringify({ schemaVersion: 2, journal }));
  assert.deepEqual(recovered.journal, journal);
  const { state } = recovered,
    plan = state.bindings[slotId].plans[0];
  const match = resolve(state, state.pages[0].slots[0]);
  assert.equal(match.animations[0].assetId, animationId);
  const choices = new Map([
    [componentId, bindingChoice(match.component, 'component', 'heading')],
    [animationId, bindingChoice(match.animations[0], 'animation', 'heading')]
  ]);
  assert.match(selectionIssue(choices, plan.componentAssetId, plan.animationAssetIds), /旧动效.*缺少完整/);
  assert.match(choices.get(animationId).label, /仅可导出/);
  assert.equal(selectionIssue(choices, componentId, []), '');
  assert.match(selectionIssue(choices, 'id-missing', []), /找不到/);
});
