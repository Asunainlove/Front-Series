// Measure long-history serialization and autosave without fixture setup or disk I/O.
import { performance } from 'node:perf_hooks';
import { largeHeadingJournal } from './fixtures/largeHeadingJournal.mjs';
import { prepareJournalDocument, prepareJournalDocumentAsync } from '../src/tools/asset-wizard/documentCodec.js';
import { createDraftWriter } from '../src/tools/asset-wizard/persistence.js';

const source = largeHeadingJournal();
const median = values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];

async function measure(run, count = 6) {
  const samples = [];
  for (let index = 0; index < count; index++) {
    const start = performance.now();
    await run();
    if (index) samples.push(performance.now() - start);
  }
  return median(samples);
}

for (const size of [12_002, 26_002]) {
  const draft = { workspaceId: `bench-${size}`, schemaVersion: 2, journal: source.slice(0, size) };
  const sync = await measure(() => prepareJournalDocument(draft, { byCount: false }));
  const asynchronous = await measure(() => prepareJournalDocumentAsync(draft, { byCount: false }));
  const autosave = await measure(async () => {
    const writer = createDraftWriter(
      () => {},
      async () => null
    );
    const result = await writer.saveAsync(draft);
    await result.archived;
  });
  console.log(
    `${size} journal entries: sync ${sync.toFixed(2)} ms; async preparation ${asynchronous.toFixed(2)} ms; ` +
      `saveAsync wall time ${autosave.toFixed(2)} ms (median of 5; setup and I/O excluded)`
  );
}
