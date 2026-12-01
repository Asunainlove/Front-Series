import { restore, VERSION } from './model.js';
import { sourceRecord } from './sources.js';
import { studioExampleDefinitions } from './studioExampleDefinitions.js';

function assetCommand([id, sourceId, name, props]) {
  const source = sourceRecord(sourceId, 'JS-CSS');
  return {
    type: 'saveAsset', id: `id-${id}`, sourceId, name, props,
    ...(source ? { variant: source.sourceVariant, integrity: source.integrity, sourceSnapshot: source.sourceSnapshot } : {})
  };
}

// Build editable examples using the same actions as manually assembled projects.
function assembleExample({ name, projectType, components, motions = [], pages }) {
  const journal = [
    { type: 'start', name, projectType },
    ...components.map(assetCommand), { type: 'continue' },
    ...motions.map(assetCommand), { type: 'continue', skip: !motions.length }
  ];
  for (const [pageKey, pageName, slots] of pages) {
    const pageId = `id-${pageKey}`;
    journal.push({ type: 'addPage', id: pageId, name: pageName });
    for (const [key, role, slotName, asset, desktop, tablet, phone, motions = []] of slots) {
      const slotId = `id-slot-${key}`;
      journal.push({ type: 'addSlot', pageId, id: slotId, role, name: slotName });
      for (const [device, [x, y, w, h]] of Object.entries({ desktop, tablet, phone })) {
        journal.push({ type: 'layout', slotId, device, box: { x, y, w, h } });
      }
      journal.push({
        type: 'plan', slotId, id: `id-plan-${key}`, name: slotName,
        componentId: `id-${asset}`, animationIds: motions.map(id => `id-${id}`)
      });
    }
  }
  journal.push({ type: 'continue' });
  return restore(JSON.stringify({ schemaVersion: VERSION, journal }));
}

export const assemblyExamples = studioExampleDefinitions.map(example => {
  const { id, cover, name, projectType, description, openLabel, components, motions = [], pages } = example;
  return {
    id, cover: cover || id + '.webp', name, projectType, description, openLabel,
    pageCount: pages.length, assetCount: components.length + motions.length,
    create: () => assembleExample(example)
  };
});

export function createStudioExampleById(id) {
  const example = studioExampleDefinitions.find(item => item.id === id);
  if (!example) throw Error('未知装配示例：' + id);
  return assembleExample(example);
}

export function createStudioExample() {
  return createStudioExampleById('studio');
}
