import test from 'node:test';
import assert from 'node:assert/strict';
import { latestPlanFor, layoutFor, memoizeAssetCheck, pageById, slotById, slotInPage } from './selectors.js';

const state = {
  pages: [
    { id: 'page-a', slots: [{ id: 'slot-a', role: 'heading' }] },
    { id: 'page-b', slots: [{ id: 'slot-b', role: 'card' }] }
  ],
  layouts: { 'slot-a': { desktop: { x: 1, y: 2, w: 3, h: 4 } } },
  bindings: { 'slot-a': { activeBindingPlanId: 'plan-a', plans: [{ bindingPlanId: 'plan-a', name: 'A' }] } }
};

test('eligibility reuse is scoped to the saved asset object, role, kind and current pass', () => {
  let calls = 0;
  const evaluate = (asset, role, kind) => {
    calls++;
    return asset.ready && role === 'card' && kind === 'component';
  };
  const check = memoizeAssetCheck(evaluate);
  const saved = { assetId: 'id-asset', ready: true };
  assert.equal(check(saved, 'card', 'component'), true);
  assert.equal(check(saved, 'card', 'component'), true);
  assert.equal(check(saved, 'card', 'animation'), false);
  assert.equal(check(saved, 'heading', 'component'), false);
  assert.equal(check(saved, 'heading', 'component'), false);
  assert.equal(check({ ...saved, ready: false }, 'card', 'component'), false);
  assert.equal(calls, 4);
  assert.equal(memoizeAssetCheck(evaluate)(saved, 'card', 'component'), true);
  assert.equal(calls, 5);
});

test('selectors keep page/slot/layout/binding queries pure and scoped', () => {
  assert.equal(pageById(state, 'page-b').id, 'page-b');
  assert.equal(slotById(state, 'slot-b').role, 'card');
  assert.equal(slotInPage(state, 'page-a', 'slot-b'), null);
  assert.deepEqual(layoutFor(state, 'slot-a', 'desktop'), { x: 1, y: 2, w: 3, h: 4 });
  assert.equal(latestPlanFor(state, 'slot-a').name, 'A');
  assert.equal(latestPlanFor(state, 'slot-b'), null);
  const savedWithoutActivation = {
    ...state,
    bindings: { 'slot-a': { activeBindingPlanId: null, plans: [{ bindingPlanId: 'plan-b', name: '最后保存的预览' }] } }
  };
  assert.equal(latestPlanFor(savedWithoutActivation, 'slot-a').name, '最后保存的预览');
});

test('slot lookup short-circuits and safely skips malformed slot collections', () => {
  const first = { id: 'slot-first', role: 'heading' };
  const pages = [
    { slots: [first] },
    {
      get slots() {
        throw new Error('lookup continued after finding the requested slot');
      }
    }
  ];

  assert.equal(slotById({ pages }, first.id), first);
  assert.equal(slotById({ pages: [{ slots: null }, { slots: [null, { id: 'slot-late' }] }] }, 'missing'), null);
});
