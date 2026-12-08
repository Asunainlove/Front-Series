import assert from 'node:assert/strict';
import test from 'node:test';
import { createRenderTargetScope } from './renderTargetScope.js';

function fakeEngine() {
  let id = 0;
  const released = [];
  return {
    released,
    target(width, height, options) {
      return { id: ++id, width, height, options };
    },
    release(target) {
      released.push(target);
    }
  };
}

test('render target scope reclaims all unretained scratch targets', () => {
  const engine = fakeEngine();
  const scope = createRenderTargetScope(engine);
  const first = scope.target(16, 16);
  const second = scope.target(8, 8);

  assert.deepEqual(scope.cleanup(), []);
  assert.deepEqual(engine.released, [first, second]);
  assert.deepEqual(scope.cleanup(), []);
  assert.equal(engine.released.length, 2);
});

test('render target scope preserves cache targets and routes explicit releases through the pool', () => {
  const engine = fakeEngine();
  const scope = createRenderTargetScope(engine);
  const cached = scope.target(16, 16);
  const scratch = scope.target(8, 8);

  scope.release(scratch);
  assert.deepEqual(scope.cleanup([cached]), []);
  assert.deepEqual(engine.released, [scratch]);
});

test('render target cleanup drains every target even when one release throws', () => {
  const released = [];
  let id = 0;
  const scope = createRenderTargetScope({
    target() {
      return { id: ++id };
    },
    release(target) {
      released.push(target.id);
      if (target.id === 1) throw new Error('lost context');
    }
  });
  scope.target(1, 1);
  scope.target(2, 2);

  const errors = scope.cleanup();
  assert.deepEqual(released, [1, 2]);
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /lost context/);
});
