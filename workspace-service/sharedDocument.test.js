import assert from 'node:assert/strict';
import test from 'node:test';
import { assemblyRecipe } from '../src/tools/asset-wizard/assemblyRuntime.js';
import { DEVICES, resolve, restore } from '../src/tools/asset-wizard/model.js';
import { sourceRecord } from '../src/tools/asset-wizard/sources.js';
import { buildSharedProject } from './sharedDocument.js';

const start = { type: 'start', name: '可见项目', projectType: '作品集' };
const page = { type: 'addPage', id: 'id-page', name: '导览' };
const heading = { type: 'addSlot', id: 'id-heading', pageId: page.id, role: 'heading', name: '本周展览' };
const gradient = 'TextAnimations/GradientText';
const border = 'Animations/ElectricBorder';
const record = document => ({ id: 'wb-test', name: 'PRIVATE dashboard', stage: 1, revision: 8, updatedAt: 123, document });
const documentFor = (journal, schemaVersion = 2) => ({ schemaVersion, journal });
const stateOf = document => restore(JSON.stringify(document)).state;
function asset(id, sourceId, name, props, options = {}) {
  return { type: 'saveAsset', id, sourceId, name, props, ...options };
}
function activation(slotId, componentId, animationIds = []) {
  return [
    { type: 'plan', slotId, id: 'id-PRIVATE-plan', name: 'PRIVATE plan label', componentId, animationIds },
    { type: 'activate', slotId, id: 'id-PRIVATE-plan' }
  ];
}

function project(document) {
  const input = record(document);
  const before = structuredClone(input);
  const shared = buildSharedProject(input);
  assert.ok(shared, 'a restorable final assembly is shareable');
  assert.deepEqual(input, before);
  assert.doesNotMatch(JSON.stringify(shared), /PRIVATE/);
  return { shared, state: stateOf(shared.document) };
}

// Compare what a page renders and what its search reads, independently of journal order/IDs.
function visiblePages(state) {
  function visibleAsset(asset, kind) {
    const { ready, props, implementation } = assemblyRecipe(asset, kind);
    assert.equal(ready, true);
    return { name: asset.name, sourceId: asset.sourceId, variant: asset.sourceVariant,
      version: asset.sourceVersion, integrity: asset.integrity, implementation, props };
  }
  return state.pages.map(page => ({
    name: page.name,
    slots: page.slots.map(slot => {
      const match = resolve(state, slot);
      return {
        name: slot.name, role: slot.role, boxes: state.layouts[slot.id],
        component: match && visibleAsset(match.component, 'component'),
        motions: match && match.animations.map(asset => visibleAsset(asset, 'animation'))
      };
    })
  }));
}

test('registry-only motion and TS-TW component keep their checked variant props, motion order, boxes and searchable slot labels', () => {
  const journal = [
    start,
    asset('id-title', gradient, '渐变标题', { children: '从这里开始', angle: 215, yoyo: false }, { variant: 'TS-TW', roles: ['heading'] }),
    asset('id-search', 'local/search', '搜索框', { placeholder: '找页面或槽位' }),
    { type: 'continue' },
    asset('id-border', border, '边框', { color: '#aabbcc', strands: 5 }, { variant: 'TS-CSS', roles: ['heading', 'status'] }),
    asset('id-fade', 'Animations/FadeContent', '显现', { delay: 0.5 }),
    { type: 'continue' }, page, heading,
    { type: 'layout', slotId: heading.id, device: 'desktop', box: { x: 10, y: 7, w: 70, h: 20 } },
    { type: 'layout', slotId: heading.id, device: 'tablet', box: { x: 7, y: 14, w: 79, h: 30 } },
    { type: 'layout', slotId: heading.id, device: 'phone', box: { x: 4, y: 17, w: 91, h: 37 } },
    ...activation(heading.id, 'id-title', ['id-fade', 'id-border']),
    { type: 'addSlot', id: 'id-field', pageId: page.id, role: 'search', name: '展览索引' },
    ...activation('id-field', 'id-search'),
    { type: 'duplicatePage', pageId: page.id, id: 'id-copy', name: '详情', slotIds: ['id-copy-title', 'id-copy-field'] },
    { type: 'layout', slotId: 'id-copy-title', device: 'phone', box: { x: 0, y: 4, w: 100, h: 20 } },
    { type: 'continue' }, { type: 'visit', stage: 0 }
  ];
  // Old v2 manifests stored registry pins outside the journal. Extra fields in that manifest are private.
  const document = { ...documentFor(journal),
    componentLibrary: [{ ...sourceRecord(gradient, 'TS-TW'), assetId: 'id-title', note: 'PRIVATE provenance', props: { children: 'PRIVATE copy' } }],
    animationLibrary: [{ ...sourceRecord(border, 'TS-CSS'), assetId: 'id-border', installCommand: 'PRIVATE install notes' }]
  };
  const original = stateOf(document);
  assert.equal(original.stage, 0);
  const { shared, state } = project(document);
  assert.deepEqual(visiblePages(state), visiblePages(original));
  assert.equal(state.stage, 4);
  assert.equal(state.componentAssets.length, 2);
  assert.equal(state.animationAssets.length, 2);
  const match = resolve(state, state.pages[0].slots[0]);
  assert.equal(match.component.previewStatus, 'installable-link');
  assert.equal(match.component.props.children, '从这里开始');
  assert.equal(match.component.props.angle, 215);
  assert.deepEqual(match.animations.map(asset => asset.sourceId), ['Animations/FadeContent', border]);
  assert.deepEqual(match.animations[1].roles, ['heading']);
  assert.equal(match.animations[1].props.strands, 5);
  const saveTitle = shared.document.journal.find(command => command.sourceId === gradient);
  assert.equal(saveTitle.integrity, sourceRecord(gradient, 'TS-TW').integrity);
  assert.deepEqual(saveTitle.props, { children: '从这里开始', angle: 215, yoyo: false });
  assert.equal(shared.document.journal.filter(command => command.type === 'duplicatePage').length, 1);
  assert.doesNotMatch(JSON.stringify(shared), /installCommand|pinnedUrl|sourceSnapshot|registryDependencies|componentLibrary/);

  const afterDeletion = documentFor([...journal, { type: 'visit', stage: 3 }, { type: 'deletePage', pageId: page.id }]);
  const remaining = project(afterDeletion).state.pages[0];
  assert.deepEqual(remaining, state.pages[1], 'the currently open page keeps its public IDs across revisions');
});

test('v1 preserves geometry and placeholders while latest saves override legacy activation pointers', () => {
  const journal = [start,
    asset('id-title', 'local/heading', '标题', { text: '公开文案' }),
    { type: 'continue' },
    asset('id-motion', 'local/rise', '入场', { durationMs: 850 }),
    asset('id-PRIVATE-motion', 'local/fade', 'PRIVATE motion only', { durationMs: 617 }),
    { type: 'continue' }, page, heading, ...activation(heading.id, 'id-title', ['id-motion']),
    { type: 'addSlot', id: 'id-temporary', pageId: page.id, role: 'search', name: 'PRIVATE deleted slot' },
    { type: 'addSlot', id: 'id-motion-only', pageId: page.id, role: 'heading', name: '预留标题' },
    ...activation('id-motion-only', null, ['id-PRIVATE-motion']),
    { type: 'addSlot', id: 'id-off', pageId: page.id, role: 'heading', name: '备用标题' },
    ...activation('id-off', 'id-title'), { type: 'activate', slotId: 'id-off', id: null },
    { type: 'deleteSlot', pageId: page.id, slotId: 'id-temporary' },
    { type: 'addPage', id: 'id-blank', name: '空白页' }, { type: 'continue' }
  ];
  const document = documentFor(journal, 1);
  const { shared, state } = project(document);
  assert.equal(shared.document.schemaVersion, 1);
  assert.deepEqual(visiblePages(state), visiblePages(stateOf(document)));
  assert.deepEqual(Object.keys(state.layouts[state.pages[0].slots[1].id]).sort(), Object.keys(DEVICES).sort());
  assert.equal(Object.keys(state.bindings).length, 2);
  assert.equal(resolve(state, state.pages[0].slots[2]).component.props.text, '公开文案');
  assert.equal(shared.document.journal.some(command => command.type === 'activate'), false);
  assert.doesNotMatch(JSON.stringify(shared), /local\/fade/);
});

test('a blocked inner layer cannot publish the rest of an unrendered stack', () => {
  const document = documentFor([start,
    asset('id-hidden', 'local/heading', 'PRIVATE hidden title', { text: 'PRIVATE obscured by wrapper' }),
    { type: 'continue' },
    // This historic installable variant is compatible with the slot, but its safe recipe is incomplete.
    asset('id-blocked', 'Animations/FadeContent', 'PRIVATE blocked effect', { duration: 1.5 }, { variant: 'TS-TW' }),
    { type: 'continue' }, page, heading, ...activation(heading.id, 'id-hidden', ['id-blocked']), { type: 'continue' }
  ]);
  const original = stateOf(document);
  const selected = resolve(original, original.pages[0].slots[0]);
  assert.equal(assemblyRecipe(selected.animations[0], 'animation').ready, false);
  const { state } = project(document);
  assert.deepEqual(state.componentAssets, []);
  assert.deepEqual(state.animationAssets, []);
  const slot = state.pages[0].slots[0];
  assert.equal(slot.name, heading.name);
  assert.equal(resolve(state, slot), null);
});

test('only replay can establish eligibility and unsafe inputs never produce a partial projection', () => {
  const atLayout = [start, { type: 'continue', skip: true }, { type: 'continue', skip: true }, page];
  const document = documentFor(atLayout);
  assert.equal(buildSharedProject(record({ ...document, stage: 4, unlocked: 4, project: start, pages: [page] })), null);
  assert.equal(buildSharedProject(record(documentFor([...atLayout, { type: 'continue' }, { type: 'PRIVATE unknown' }]))), null);
  assert.equal(buildSharedProject(record(documentFor(atLayout, 99))), null);
  const bad = asset('id-x', gradient, 'PRIVATE invalid', { onClick: 'PRIVATE handler' }, { variant: 'TS-TW' });
  assert.equal(buildSharedProject(record(documentFor([start, bad, ...atLayout.slice(1), { type: 'continue' }]))), null);
  const { shared, state } = project(documentFor([...atLayout, { type: 'continue' }]));
  assert.deepEqual(state.pages[0].slots, []);
  assert.deepEqual(shared.document.journal.map(command => command.type), ['start', 'continue', 'continue', 'addPage', 'continue']);
});

test('a legal project with many repeated pages fits the public journal replay limit', () => {
  const journal = [start, asset('id-title', 'local/heading', '标题', { text: '展厅' }),
    { type: 'continue' }, { type: 'continue', skip: true }, page];
  const slotCount = 20;
  const copyCount = 100;
  for (let i = 0; i < slotCount; i++) {
    const slotId = `id-slot-${i}`;
    journal.push({ ...heading, id: slotId, name: `展区 ${i}` });
    for (const device of Object.keys(DEVICES)) {
      journal.push({ type: 'layout', slotId, device, box: { x: 3, y: i * 3, w: 94, h: 8 } });
    }
    journal.push(...activation(slotId, 'id-title'));
  }
  // Fully expanding 101 pages with 20 bound slots would take over 12,000 operations.
  for (let i = 0; i < copyCount; i++) {
    journal.push({ type: 'duplicatePage', id: `id-page-${i}`, pageId: page.id, name: `展馆 ${i}`,
      slotIds: Array.from({ length: slotCount }, (_, slot) => `id-copy-${i}-${slot}`) });
  }
  journal.push({ type: 'continue' });
  const { shared, state } = project(documentFor(journal));
  assert.equal(
    shared.document.journal.length,
    journal.length - journal.filter(command => command.type === 'activate').length
  );
  assert.equal(shared.document.journal.some(command => command.type === 'activate'), false);
  assert.equal(state.pages.length, 1 + copyCount);
  const lastSlot = state.pages.at(-1).slots.at(-1);
  assert.equal(lastSlot.name, '展区 19');
  assert.deepEqual(state.layouts[lastSlot.id].phone, { x: 3, y: 57, w: 94, h: 8 });
  assert.equal(resolve(state, lastSlot).component.props.text, '展厅');
});
