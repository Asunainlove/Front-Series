import assert from 'node:assert/strict';
import test from 'node:test';
import { MIN_TRIM_SPAN, moveTrimEnd, moveTrimStart } from './timelineRange.js';

test('trim handles normal-duration clips without crossing the opposite handle', () => {
  assert.deepEqual(moveTrimStart(9.9, [2, 8], 10), [7.8, 8]);
  assert.deepEqual(moveTrimEnd(0.1, [2, 8], 10), [2, 2.2]);
  assert.deepEqual(moveTrimStart(-1, [2, 8], 10), [0, 8]);
  assert.deepEqual(moveTrimEnd(20, [2, 8], 10), [2, 10]);
});

test('trim remains valid for clips shorter than the nominal minimum span', () => {
  const duration = 0.12;
  const span = Math.min(MIN_TRIM_SPAN, duration);
  const startRange = moveTrimStart(0.1, [0, duration], duration);
  const endRange = moveTrimEnd(0, [0, duration], duration);

  assert.deepEqual(startRange, [0, duration]);
  assert.deepEqual(endRange, [0, duration]);
  for (const [start, end] of [startRange, endRange]) {
    assert.ok(start >= 0 && end <= duration && end > start);
    assert.ok(end - start >= span);
  }
});

test('trim normalizes a short saved range while moving either handle', () => {
  const duration = 3;
  const first = moveTrimStart(2.8, [2.95, 3], duration);
  const second = moveTrimEnd(2.5, [2.95, 3], duration);

  assert.ok(first[0] >= 0 && first[1] <= duration && first[1] - first[0] >= MIN_TRIM_SPAN);
  assert.ok(second[0] >= 0 && second[1] <= duration && second[1] - second[0] >= MIN_TRIM_SPAN);
});
