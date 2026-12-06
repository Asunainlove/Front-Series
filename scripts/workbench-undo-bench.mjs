import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { largeHeadingJournal } from './fixtures/largeHeadingJournal.mjs';
import { replayJournal } from '../src/tools/asset-wizard/model.js';
import { createSession, reduceSession } from '../src/tools/asset-wizard/workbenchSession.js';

const journal = largeHeadingJournal();
const base = { ...createSession(null), journal, state: replayJournal(journal) };
const undo = Object.freeze({ type: 'undo' });
function measure(step) {
  const samples = [];
  let result;
  for (let run = 0; run < 6; run++) {
    result = { ...base }; // cold cache on every sample, as after re-opening a draft
    const start = performance.now();
    for (let i = 0; i < 16; i++) result = step(result);
    if (run) samples.push(performance.now() - start);
  }
  return { median: samples.sort((a, b) => a - b)[2], result };
}
const reference = measure(session => {
  const journal = session.journal.slice(0, -1);
  return {
    ...session,
    journal,
    state: replayJournal(journal, session.state.schemaVersion),
    future: [session.journal.at(-1), ...session.future]
  };
});
const windowed = measure(session => reduceSession(session, undo));
assert.deepEqual(windowed.result, reference.result);
console.log(`16 undos after reopening ${journal.length} actions (median of 5; fixture creation and I/O excluded)`);
console.log(`Full replay: ${reference.median.toFixed(2)} ms; bounded undo: ${windowed.median.toFixed(2)} ms`);
