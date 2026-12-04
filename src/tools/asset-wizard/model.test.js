import test from 'node:test';
import assert from 'node:assert/strict';
import { initial, MAX_LIBRARY_ASSETS, MAX_REPLAY_ENTRIES, replayJournal, update, resolve, restore } from './model.js';
import { getComponentCatalog } from '../../utils/catalog.js';
import { componentMap } from '../../constants/Components.js';
import { staticPreview } from './delivery.js';
import { manifest } from './projectManifest.js';
import { references, getAdapter } from './catalog.js';
import { sourceRecord, sourceSnapshotFor } from './sources.js';
import { compareProject, migrateDocument } from './migration.js';

const start = { type: 'start', name: '设计 <项目>', projectType: '作品集' };
const save = { type: 'saveAsset', id: 'id-title', sourceId: 'local/heading', name: '标题 A', value: '<标题>' };
const cmds = [
  start,
  save,
  { type: 'reference', sourceId: 'TextAnimations/GradientText' },
  { type: 'continue' },
  { type: 'saveAsset', id: 'id-fade', sourceId: 'local/fade', name: '淡入', value: 320 },
  { type: 'continue' },
  { type: 'addPage', id: 'id-page', name: '首页' },
  { type: 'addSlot', id: 'id-slot', pageId: 'id-page', role: 'heading' }
];
const plan = {
  type: 'plan',
  slotId: 'id-slot',
  id: 'id-plan',
  name: '蓝版',
  componentId: 'id-title',
  animationIds: ['id-fade']
};
const run = actions => actions.reduce(update, initial());

function seededRandom(seed) {
  let value = seed >>> 0;
  return () => (value = (Math.imul(value, 1664525) + 1013904223) >>> 0) / 2 ** 32;
}

const choose = (random, values) => values[Math.floor(random() * values.length)];

test('unrelated reducer events do not scan page or slot state', () => {
  const pages = new Proxy([], {
    get(target, property, receiver) {
      if (property === 'find' || property === 'flatMap') throw new Error('unrelated event scanned pages');
      return Reflect.get(target, property, receiver);
    }
  });
  const state = { ...initial(), pages };
  const visited = update(state, { type: 'visit', stage: 0 });

  assert.notEqual(visited, state);
  assert.equal(visited.stage, 0);
  assert.equal(visited.pages, pages);
});

test('初始化、资产阶段和显式跳过控制布局门禁', () => {
  let s = initial();
  for (const a of [{ type: 'visit', stage: 3 }, cmds[6], save, { type: 'continue' }]) assert.equal(update(s, a), s);
  s = update(s, start);
  assert.equal(update(s, { type: 'continue' }), s);
  assert.equal(update(s, { type: 'continue', skip: 'false' }), s);
  assert.throws(() =>
    restore(JSON.stringify({ schemaVersion: 2, journal: [start, { type: 'continue', skip: 'false' }] }))
  );
  s = update(s, { type: 'continue', skip: true });
  s = update(s, { type: 'continue', skip: true });
  assert.deepEqual(s.decisions, { component: 'skipped', animation: 'skipped' });
  assert.deepEqual(s.pages, []);
  assert.equal(update(s, { type: 'continue' }), s);
});
test('公开资产可按固定 registry revision 保存；未知 source 与用户许可声明不受信任', () => {
  const catalog = getComponentCatalog();
  assert.ok(catalog.some(r => r.key === 'TextAnimations/GradientText' && typeof componentMap[r.slug] === 'function'));
  const s = run([start]);
  const linked = update(s, { ...save, sourceId: 'TextAnimations/GradientText', licenseStatus: 'verified' });
  assert.equal(linked.componentAssets.length, 1);
  assert.equal(linked.componentAssets[0].licenseStatus, 'MIT + Commons Clause');
  assert.equal(linked.componentAssets[0].sourceVersion, sourceRecord('TextAnimations/GradientText').sourceVersion);
  for (const sourceId of ['__proto__', 'arbitrary-url']) assert.equal(update(s, { ...save, sourceId }), s);
});
test('公开链接资产能编辑已识别参数且保持 assetId；未定义参数与变更摘要会被拒绝', () => {
  const sourceId = 'Backgrounds/Antigravity',
    source = sourceRecord(sourceId),
    s = run([start]);
  assert.ok(source.schema.complete);
  const saved = update(s, {
    type: 'saveReferenceAsset',
    id: 'id-link',
    sourceId,
    name: '粒子背景',
    variant: 'JS-CSS',
    sourceVersion: source.sourceVersion,
    integrity: source.integrity,
    roles: ['background']
  });
  assert.equal(saved.componentAssets[0].props.count, 1500);
  const edited = update(saved, {
    type: 'editAsset',
    id: 'id-link',
    sourceId,
    name: '粒子背景 2',
    props: { count: 1800 }
  });
  assert.equal(edited.componentAssets[0].assetId, 'id-link');
  assert.equal(edited.componentAssets[0].name, '粒子背景 2');
  assert.equal(edited.componentAssets[0].props.count, 1800);
  assert.equal(
    update(saved, { type: 'editAsset', id: 'id-link', sourceId, name: '坏字段', props: { notAProp: 'x' } }),
    saved
  );
  assert.equal(
    update(saved, {
      type: 'editAsset',
      id: 'id-link',
      sourceId,
      name: '坏摘要',
      sourceVersion: 'other',
      props: { count: 1800 }
    }),
    saved
  );
});
test('registry entry、fingerprint 和 variant 被 binding resolver 核验', () => {
  const linkedRef = references.find(r => r.kind === 'component' && !getAdapter(r.sourceId) && r.entry);
  assert.ok(linkedRef);
  const state = run([
    start,
    {
      type: 'saveReferenceAsset',
      id: 'id-link',
      sourceId: linkedRef.sourceId,
      name: '链接组件',
      variant: 'JS-CSS',
      roles: ['card']
    },
    { type: 'continue' },
    { type: 'continue', skip: true },
    { type: 'addPage', id: 'id-page', name: '首页' },
    { type: 'addSlot', id: 'id-slot', pageId: 'id-page', role: 'card' }
  ]);
  const asset = state.componentAssets[0],
    slot = state.pages[0].slots[0];
  const assigned = update(state, {
    type: 'plan',
    slotId: slot.id,
    id: 'id-plan',
    name: '公开链接',
    componentId: asset.assetId,
    animationIds: []
  });
  assert.ok(resolve(assigned, slot));
  assert.equal(resolve({ ...assigned, componentAssets: [{ ...asset, integrity: 'tampered' }] }, slot), null);
  assert.equal(resolve({ ...assigned, componentAssets: [{ ...asset, sourceVariant: 'TS-CSS' }] }, slot), null);
});

test('asset resolution preserves first-match behavior and rebuilds indexes for replacement arrays', () => {
  const state = run([
    start,
    save,
    { type: 'continue' },
    { type: 'continue', skip: true },
    { type: 'addPage', id: 'id-page', name: '首页' },
    { type: 'addSlot', id: 'id-slot', pageId: 'id-page', role: 'heading' },
    { ...plan, animationIds: [] }
  ]);
  const slot = state.pages[0].slots[0];
  const first = { ...state.componentAssets[0] };
  const duplicate = { ...first, sourceVersion: 'invalid' };
  const duplicateState = { ...state, componentAssets: [first, duplicate] };

  assert.equal(resolve(duplicateState, slot).component, first);
  assert.equal(resolve({ ...duplicateState, componentAssets: [duplicate] }, slot), null);
});

test('不完整 schema 不会自动生成可执行 adapter', () => {
  assert.equal(getAdapter('TextAnimations/CircularText'), undefined);
  const reference = references.find(item => item.sourceId === 'TextAnimations/CircularText');
  assert.equal(reference?.previewStatus, 'installable-link');
});

test('未经本地核验的旧修订仅作原始数据；主动迁移副本才安装当前修订', () => {
  const sourceId = 'Backgrounds/Antigravity',
    current = sourceRecord(sourceId);
  const oldSnapshot = {
    ...sourceSnapshotFor(current),
    sourceVersion: 'e'.repeat(40),
    integrity: 'a'.repeat(64),
    dependencies: ['@retired/public-package@^1.2.3']
  };
  const saveOld = {
    type: 'saveReferenceAsset',
    id: 'id-old-link',
    sourceId,
    name: '历史粒子背景',
    variant: 'JS-CSS',
    sourceVersion: oldSnapshot.sourceVersion,
    integrity: oldSnapshot.integrity,
    sourceSnapshot: oldSnapshot,
    roles: ['background']
  };
  const archivedState = run([start, saveOld]);
  assert.equal(archivedState.componentAssets.length, 1);
  assert.deepEqual(archivedState.componentAssets[0].dependencies, oldSnapshot.dependencies);
  assert.equal(resolve(archivedState, { id: 'id-slot', role: 'background' }), null);
  const doc = {
    schemaVersion: 2,
    journal: [start, saveOld],
    componentLibrary: [archivedState.componentAssets[0]]
  };
  const restored = restore(JSON.stringify(doc));
  assert.equal(restored.state.componentAssets[0].archiveOnly, true);
  assert.ok(compareProject(doc).some(change => change.item === sourceId + ' · sourceVersion'));
  const legacyJournal = { ...saveOld };
  delete legacyJournal.sourceSnapshot;
  const restoredFromLibrary = restore(
    JSON.stringify({
      schemaVersion: 2,
      journal: [start, legacyJournal],
      componentLibrary: [
        {
          ...current,
          ...oldSnapshot,
          assetId: saveOld.id,
          props: {},
          roles: ['background'],
          distributionStatus: 'registry-link',
          previewStatus: 'installable-link'
        }
      ]
    })
  );
  assert.equal(restoredFromLibrary.state.componentAssets[0].sourceVersion, oldSnapshot.sourceVersion);
  assert.equal(restoredFromLibrary.state.componentAssets[0].archiveOnly, true);
  const migrated = migrateDocument(doc);
  assert.equal(migrated.state.componentAssets[0].assetId, 'id-old-link');
  assert.equal(migrated.state.componentAssets[0].sourceVersion, current.sourceVersion);
  assert.notEqual(migrated.state.componentAssets[0].sourceSnapshot.sourceVersion, oldSnapshot.sourceVersion);
  const forged = {
    ...saveOld,
    sourceSnapshot: {
      ...oldSnapshot,
      pinnedUrl: 'https://attacker.invalid/component.json',
      dependencies: ['attacker-package@1.0.0']
    }
  };
  const forgedArchive = update(run([start]), forged).componentAssets[0];
  assert.equal(forgedArchive.archiveOnly, true);
  assert.doesNotMatch(forgedArchive.pinnedUrl, /attacker\.invalid/);
});

test('保存与收藏不产生绑定；不创建自动页面', () => {
  const s = run(cmds.slice(0, 6));
  assert.equal(s.componentAssets.length, 1);
  assert.equal(s.animationAssets.length, 1);
  assert.equal(s.pages.length, 0);
  assert.deepEqual(s.bindings, {});
  assert.equal(s.candidateSessions.component.length, 1);
});
test('保存的最新可预览方案直接渲染；没有组件或引用失效时不回退', () => {
  const journal = [...cmds, plan];
  const s = run(journal);
  assert.deepEqual(replayJournal(journal), s);
  const slot = s.pages[0].slots[0];
  assert.equal(s.bindings[slot.id].activeBindingPlanId, null);
  assert.equal(resolve(s, slot).component.assetId, save.id);
  assert.equal(resolve({ ...s, animationAssets: [] }, slot), null);
  assert.equal(resolve({ ...s, componentAssets: [{ ...s.componentAssets[0], sourceVersion: 2 }] }, slot), null);
  const emptyLatest = update(s, { ...plan, id: 'id-empty', componentId: null });
  assert.equal(resolve(emptyLatest, slot), null);
  const latest = update(emptyLatest, { ...plan, id: 'id-latest', name: '最新可预览方案' });
  assert.equal(latest.bindings[slot.id].activeBindingPlanId, null);
  assert.equal(resolve(latest, slot).component.assetId, save.id);
  assert.equal(
    resolve(
      {
        ...latest,
        componentAssets: latest.componentAssets.map(asset =>
          asset.assetId === save.id ? { ...asset, sourceVersion: 2 } : asset
        )
      },
      slot
    ),
    null
  );
  const legacyPointerCannotSelectAnOlderPlan = {
    ...emptyLatest,
    bindings: { ...emptyLatest.bindings, [slot.id]: { ...emptyLatest.bindings[slot.id], activeBindingPlanId: plan.id } }
  };
  assert.equal(resolve(legacyPointerCannotSelectAnOlderPlan, slot), null);
});
test('断点布局、跨页槽位与方案各自独立', () => {
  const s = run([...cmds, plan]);
  const next = update(s, {
    type: 'layout',
    slotId: 'id-slot',
    device: 'phone',
    box: { x: 3, y: 4, w: 55, h: 30, props: 'bad' }
  });
  assert.deepEqual(next.layouts['id-slot'].phone, { x: 3, y: 4, w: 55, h: 30 });
  assert.equal(next.layouts['id-slot'].desktop, s.layouts['id-slot'].desktop);
  assert.equal(next.bindings, s.bindings);
  assert.equal(next.pages, s.pages);
  const two = update(next, { type: 'addPage', id: 'id-two', name: '第二页' });
  const removed = update(two, { type: 'deletePage', pageId: 'id-page' });
  assert.equal(removed.pages[0].id, 'id-two');
  assert.deepEqual(removed.bindings, {});
  assert.deepEqual(removed.layouts, {});
});
test('duplicatePage allocates fresh slot IDs and rejects collisions across pages', () => {
  const state = run(cmds);
  const collision = update(state, {
    type: 'duplicatePage',
    pageId: 'id-page',
    id: 'id-copy',
    name: '复制页',
    slotIds: ['id-slot']
  });
  assert.equal(collision, state);

  const duplicated = update(state, {
    type: 'duplicatePage',
    pageId: 'id-page',
    id: 'id-copy',
    name: '复制页',
    slotIds: ['id-copy-slot']
  });
  assert.equal(duplicated.pages.length, 2);
  assert.equal(duplicated.pages[1].slots[0].id, 'id-copy-slot');
  assert.deepEqual(duplicated.layouts['id-copy-slot'], state.layouts['id-slot']);
  assert.notEqual(duplicated.layouts['id-copy-slot'], state.layouts['id-slot']);
});

test('不兼容角色不能绑定，被任意方案引用的资产不能删除', () => {
  const s = run([...cmds, plan]);
  const extra = update(s, { ...cmds[7], id: 'id-search', role: 'search' });
  assert.equal(update(extra, { ...plan, slotId: 'id-search' }), extra);
  const prev = update(s, { type: 'visit', stage: 1 });
  assert.equal(update(prev, { type: 'deleteAsset', id: save.id }), prev);
});
test('restore page replay matches reducer semantics across slot, layout, plan and ID lifecycles', () => {
  const journal = [
    start,
    { type: 'continue', skip: true },
    { type: 'continue', skip: true },
    { type: 'addPage', id: 'id-first-page', name: '第一版首页' },
    { type: 'addSlot', id: 'id-first-slot', pageId: 'id-first-page', role: 'heading' },
    { type: 'layout', slotId: 'id-first-slot', device: 'phone', box: { x: 15, y: 20, w: 60, h: 25 } },
    {
      type: 'plan',
      slotId: 'id-first-slot',
      id: 'id-first-plan',
      name: '空白方案',
      componentId: null,
      animationIds: []
    },
    { type: 'addPage', id: 'id-second-page', name: '第二页' },
    {
      type: 'duplicatePage',
      pageId: 'id-first-page',
      id: 'id-copy-page',
      name: '复制页',
      slotIds: ['id-copy-slot']
    },
    { type: 'renamePage', pageId: 'id-copy-page', name: '复制页（已改名）' },
    { type: 'deleteSlot', pageId: 'id-first-page', slotId: 'id-first-slot' },
    { type: 'addSlot', id: 'id-first-slot', pageId: 'id-second-page', role: 'search' },
    { type: 'deletePage', pageId: 'id-copy-page' },
    { type: 'addPage', id: 'id-copy-page', name: '重建复制页' }
  ];
  const restored = restore(JSON.stringify({ schemaVersion: 2, journal }));

  assert.deepEqual(restored.state, run(journal));
  assert.throws(
    () =>
      restore(
        JSON.stringify({
          schemaVersion: 2,
          journal: [...journal, { type: 'addPage', id: 'id-second-page', name: '重复页' }]
        })
      ),
    /addPage/
  );
});

test('indexed replay matches reducer semantics across seeded asset, page, slot, and plan lifecycles', () => {
  const coverage = new Map();

  for (const seed of [7, 83, 2026, 12002, 49157, 65521]) {
    const random = seededRandom(seed);
    const journal = [];
    let state = initial();
    let serial = 0;
    const nextId = kind => `id-fuzz-${seed}-${kind}-${serial++}`;
    const apply = action => {
      const next = update(state, action, { replaying: true });
      if (next === state) return false;
      state = next;
      journal.push(action);
      coverage.set(action.type, (coverage.get(action.type) || 0) + 1);
      return true;
    };

    assert.ok(apply({ type: 'start', name: `Fuzz project ${seed}`, projectType: '作品集' }));
    const headingId = nextId('heading');
    const reusedId = nextId('reused');
    const fadeId = nextId('fade');
    const riseId = nextId('rise');
    assert.ok(apply({ type: 'saveAsset', id: headingId, sourceId: 'local/heading', name: 'Heading', value: 'Title' }));
    assert.ok(
      apply({ type: 'saveAsset', id: reusedId, sourceId: 'local/heading', name: 'Before delete', value: 'Old' })
    );
    assert.ok(apply({ type: 'deleteAsset', id: reusedId }));
    assert.ok(apply({ type: 'saveAsset', id: reusedId, sourceId: 'local/heading', name: 'Reused ID', value: 'New' }));
    assert.ok(apply({ type: 'continue' }));
    assert.ok(apply({ type: 'saveAsset', id: fadeId, sourceId: 'local/fade', name: 'Fade', value: 320 }));
    assert.ok(apply({ type: 'saveAsset', id: riseId, sourceId: 'local/rise', name: 'Rise', value: 280 }));
    assert.ok(apply({ type: 'continue' }));

    for (let step = 0; step < 240; step++) {
      const pages = state.pages;
      const page = pages.length ? choose(random, pages) : null;
      const slots = pages.flatMap(current => current.slots.map(slot => ({ page: current, slot })));
      const pair = slots.length ? choose(random, slots) : null;
      const operation = Math.floor(random() * 10);
      let action;

      if (operation <= 1 || !page) {
        action = { type: 'addPage', id: nextId('page'), name: `Page ${step}` };
      } else if (operation === 2 || (operation === 8 && pages.length <= 1)) {
        action = {
          type: 'addSlot',
          id: nextId('slot'),
          pageId: page.id,
          role: choose(random, ['heading', 'search', 'subscribe', 'card', 'button', 'background', 'control', 'status']),
          name: `Slot ${step}`
        };
      } else if (operation === 3) {
        action = {
          type: 'duplicatePage',
          id: nextId('copy'),
          pageId: page.id,
          name: `Copy ${step}`,
          slotIds: page.slots.map(() => nextId('copy-slot'))
        };
      } else if (operation === 4 && pair) {
        action = { type: 'renamePage', pageId: pair.page.id, name: `Renamed ${step}` };
      } else if (operation === 5 && pair) {
        action = {
          type: 'layout',
          slotId: pair.slot.id,
          device: choose(random, ['desktop', 'tablet', 'phone']),
          box: {
            x: Math.floor(random() * 120) - 10,
            y: Math.floor(random() * 120) - 10,
            w: Math.floor(random() * 110),
            h: Math.floor(random() * 110)
          }
        };
      } else if ((operation === 6 || operation === 9) && pair) {
        action = {
          type: 'plan',
          slotId: pair.slot.id,
          id: nextId('plan'),
          name: `Plan ${step}`,
          componentId: pair.slot.role === 'heading' && random() < 0.5 ? headingId : null,
          animationIds: random() < 0.5 ? [fadeId] : random() < 0.5 ? [riseId, fadeId] : []
        };
      } else if (operation === 7 && pair) {
        action = { type: 'deleteSlot', pageId: pair.page.id, slotId: pair.slot.id };
      } else if (operation === 8 && pages.length > 1) {
        action = { type: 'deletePage', pageId: page.id };
      }

      if (action) apply(action);
    }

    assert.deepEqual(replayJournal(journal), state, `indexed replay differed for seed ${seed}`);
  }

  for (const type of [
    'addPage',
    'addSlot',
    'duplicatePage',
    'renamePage',
    'layout',
    'plan',
    'deleteSlot',
    'deletePage'
  ]) {
    assert.ok(coverage.get(type) > 0, `random histories exercised ${type}`);
  }
});

test('JSON 往返保留版本和引用，导入不会采信覆盖的许可/布局', () => {
  const s = run(cmds),
    raw = JSON.parse(manifest(s, cmds));
  assert.equal(raw.referenceOnly[0].licenseStatus, 'MIT + Commons Clause');
  raw.componentLibrary[0].sourceVersion = 999;
  assert.deepEqual(restore(JSON.stringify(raw)).state, s);
  assert.throws(() => restore('{'));
  assert.throws(() => restore(JSON.stringify({ ...raw, schemaVersion: 900 })));
  assert.throws(() => restore(JSON.stringify({ ...raw, journal: [save] })));
});

test('direct journal replay enforces the same history boundary as document restore', () => {
  assert.throws(
    () => replayJournal(Array.from({ length: MAX_REPLAY_ENTRIES + 1 }, () => ({ type: 'visit', stage: 0 }))),
    /无法识别项目版本或历史格式/
  );
});

test('new asset saves respect the combined library limit while edits and journal replay remain compatible', () => {
  const saved = run([start, save]);
  const fullLibrary = [
    saved.componentAssets[0],
    ...Array.from({ length: MAX_LIBRARY_ASSETS - 1 }, (_, index) => ({ assetId: `id-cap-${index}` }))
  ];
  const full = { ...saved, componentAssets: fullLibrary };
  const duplicateCopy = { ...save, id: 'id-over-limit' };

  assert.equal(update(full, duplicateCopy), full);
  const fullAnimationStage = { ...full, stage: 2 };
  assert.equal(
    update(fullAnimationStage, {
      type: 'saveAsset',
      id: 'id-over-limit',
      sourceId: 'local/fade',
      name: '淡入',
      value: 320
    }),
    fullAnimationStage
  );

  const edited = update(full, { type: 'editAsset', id: save.id, name: '标题 B', props: { text: '继续编辑' } });
  assert.equal(edited.componentAssets.length, MAX_LIBRARY_ASSETS);
  assert.equal(edited.componentAssets[0].name, '标题 B');

  const replayed = update(full, duplicateCopy, { replaying: true });
  assert.equal(replayed.componentAssets.length, MAX_LIBRARY_ASSETS + 1);
});

test('historical replay remains compatible while explicit imports enforce the library cap', () => {
  const journal = [
    start,
    ...Array.from({ length: MAX_LIBRARY_ASSETS + 1 }, (_, index) => ({
      type: 'saveAsset',
      id: `id-legacy-${index}`,
      sourceId: 'local/heading',
      name: `历史标题 ${index}`,
      value: '历史内容'
    }))
  ];

  const replayed = replayJournal(journal);
  assert.equal(replayed.componentAssets.length, MAX_LIBRARY_ASSETS + 1);
  assert.equal(
    restore(JSON.stringify({ schemaVersion: 2, journal })).state.componentAssets.length,
    MAX_LIBRARY_ASSETS + 1
  );
  assert.throws(
    () => restore(JSON.stringify({ schemaVersion: 2, journal }), { enforceLibraryLimit: true }),
    /素材库超过 12,000 项导入上限/
  );
});

test('indexed asset replay preserves edit, deletion, and ID reuse behavior', () => {
  const journal = [
    start,
    save,
    { type: 'editAsset', id: save.id, name: '标题 B', props: { text: '更新' } },
    { type: 'deleteAsset', id: save.id },
    { ...save, name: '标题 C', value: '重新加入' }
  ];
  const expected = journal.reduce((state, action) => update(state, action, { replaying: true }), initial());

  assert.deepEqual(replayJournal(journal), expected);
  assert.equal(replayJournal(journal).componentAssets[0].name, '标题 C');
});

test('indexed replay uses live asset counts and compacts deletions without changing order', () => {
  const second = { ...save, id: 'id-second', name: '标题 B' };
  const reused = { ...save, name: '标题 A2' };
  const journal = [start, save, second, { type: 'deleteAsset', id: save.id }, reused, { type: 'continue' }];
  const expected = journal.reduce((state, action) => update(state, action, { replaying: true }), initial());
  const replayed = replayJournal(journal);

  assert.deepEqual(replayed, expected);
  assert.deepEqual(
    replayed.componentAssets.map(asset => asset.assetId),
    [second.id, save.id]
  );
  assert.equal(replayed.decisions.component, 'saved');

  const emptied = [start, save, { type: 'deleteAsset', id: save.id }, { type: 'continue', skip: true }];
  const emptyExpected = emptied.reduce((state, action) => update(state, action, { replaying: true }), initial());
  const emptyReplay = replayJournal(emptied);

  assert.deepEqual(emptyReplay, emptyExpected);
  assert.deepEqual(emptyReplay.componentAssets, []);
  assert.equal(emptyReplay.decisions.component, 'skipped');
});

test('indexed replay library cap counts live assets after deletion and ID reuse', () => {
  const journal = [start, save, { type: 'deleteAsset', id: save.id }, { ...save, name: '标题 B' }];
  const replayed = replayJournal(journal, 2, { maxLibraryAssets: 1 });

  assert.equal(replayed.componentAssets.length, 1);
  assert.equal(replayed.componentAssets[0].assetId, save.id);
  assert.equal(replayed.componentAssets[0].name, '标题 B');
});

test('indexed replay keeps asset IDs globally unique while allowing reuse after deletion', () => {
  const sharedId = 'id-shared-asset';
  const journal = [
    start,
    { ...save, id: sharedId },
    { type: 'deleteAsset', id: sharedId },
    { type: 'continue', skip: true },
    { type: 'saveAsset', id: sharedId, sourceId: 'local/fade', name: '淡入', value: 320 }
  ];
  const expected = journal.reduce((state, action) => update(state, action, { replaying: true }), initial());

  assert.deepEqual(replayJournal(journal), expected);
  assert.equal(replayJournal(journal).animationAssets[0].assetId, sharedId);

  const duplicateAcrossKinds = [...journal.slice(0, 2), { type: 'continue' }, journal.at(-1)];
  assert.throws(() => replayJournal(duplicateAcrossKinds), /saveAsset/);
});

test('restore rejects malformed libraries and only explicit imports reject oversized manifests', () => {
  const oversized = Array.from({ length: MAX_LIBRARY_ASSETS + 1 }, (_, index) => ({
    assetId: `id-${index}`,
    sourceId: 'Removed/OldAsset'
  }));

  assert.doesNotThrow(() => restore(JSON.stringify({ schemaVersion: 2, journal: [], componentLibrary: oversized })));
  assert.throws(
    () =>
      restore(JSON.stringify({ schemaVersion: 2, journal: [], componentLibrary: oversized }), {
        enforceLibraryLimit: true
      }),
    /素材库超过 12,000 项导入上限/
  );
  assert.throws(
    () => restore(JSON.stringify({ schemaVersion: 2, journal: [], componentLibrary: {} })),
    /无法识别项目版本或历史格式/
  );
});

test('静态快照转义文本，保存方案后直接输出实现', () => {
  const s = run([...cmds, plan]);
  const html = staticPreview(s);
  assert.match(html, /&lt;标题&gt;/);
  assert.doesNotMatch(html, /<标题>/);
  assert.match(html, /prefers-reduced-motion/);
});
