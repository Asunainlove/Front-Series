import assert from 'node:assert/strict';
import test from 'node:test';
import { renderWithContext } from './renderGuard.js';

test('render guard preserves successful frame results', () => {
  const engine = { lost: false };
  const result = { frame: 'ready' };
  assert.equal(
    renderWithContext(engine, () => result),
    result
  );
});

test('render guard stops work when the export or shared graphics context is already lost', () => {
  let calls = 0;
  assert.throws(() => renderWithContext({ lost: true }, () => (calls += 1)), /graphics context was lost/i);
  assert.throws(
    () => renderWithContext({ lost: false, parent: { lost: true } }, () => (calls += 1)),
    /graphics context was lost/i
  );
  assert.equal(calls, 0);
});

test('render guard rejects a context lost during frame rendering', () => {
  const engine = { lost: false };
  let calls = 0;
  assert.throws(
    () =>
      renderWithContext(engine, () => {
        calls += 1;
        engine.lost = true;
      }),
    /graphics context was lost/i
  );
  assert.equal(calls, 1);
});
