/* eslint-env node */
// Measure repeated bindings end to end, including serialization and ZIP packaging, but not fixture setup or disk I/O.
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { restore } from '../src/tools/asset-wizard/model.js';
import { appFiles } from '../src/tools/asset-wizard/exportApp.js';
import { exportPackage } from '../src/tools/asset-wizard/archive.js';
import { readPackage } from '../src/tools/asset-wizard/archiveReader.js';
import { brief, staticPreview } from '../src/tools/asset-wizard/delivery.js';

const count = 1000;
const journal = [
  { type: 'start', name: 'Repeated bindings', projectType: 'Benchmark' },
  {
    type: 'saveReferenceAsset',
    id: 'id-card',
    sourceId: 'Components/CardSwap',
    name: 'Card',
    props: { children: 'Card content' }
  },
  { type: 'continue' },
  { type: 'continue', skip: true },
  { type: 'addPage', id: 'id-page', name: 'Page' }
];
for (let i = 0; i < count; i++) {
  journal.push({ type: 'addSlot', id: `id-slot-${i}`, pageId: 'id-page', role: 'card' });
  journal.push({
    type: 'plan',
    id: `id-plan-${i}`,
    slotId: `id-slot-${i}`,
    componentId: 'id-card',
    animationIds: [],
    name: 'Active'
  });
}
const { state } = restore(JSON.stringify({ schemaVersion: 2, journal }));
const result = JSON.parse(appFiles(state)['app/src/site.json']);
assert.equal(result.pages[0].slots.length, count);
assert.ok(result.pages[0].slots.every(slot => slot.render?.component === 'id-card'));
const zip = exportPackage(state, journal);
const imported = await readPackage(zip);
assert.deepEqual(imported.state, state);
assert.equal(imported.journal.length, journal.length);
assert.equal(imported.state.pages[0].slots.length, count);
for (const [label, run] of Object.entries({
  app: () => appFiles(state),
  html: () => staticPreview(state),
  brief: () => brief(state),
  zip: () => exportPackage(state, journal)
})) {
  const warmup = run();
  const artifactBytes = warmup instanceof Uint8Array ? warmup.byteLength : null;
  const samples = Array.from({ length: 7 }, () => {
    const start = performance.now();
    run();
    return performance.now() - start;
  }).sort((a, b) => a - b);
  const size = artifactBytes === null ? '' : ', ' + artifactBytes + ' archive bytes';
  console.log(`${label}: ${samples[3].toFixed(2)} ms median${size} (7 runs, ${count} slots, 1 saved asset)`);
}
