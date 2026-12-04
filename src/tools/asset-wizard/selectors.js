export const pagesOf = state => (Array.isArray(state?.pages) ? state.pages : []);
export const pageById = (state, pageId) => pagesOf(state).find(page => page.id === pageId) || null;
export const pageSlots = (state, pageId) => pageById(state, pageId)?.slots || [];
export const slotById = (state, slotId) => {
  for (const page of pagesOf(state)) {
    for (const slot of Array.isArray(page?.slots) ? page.slots : []) {
      if (slot?.id === slotId) return slot;
    }
  }
  return null;
};
export const slotInPage = (state, pageId, slotId) => pageSlots(state, pageId).find(slot => slot.id === slotId) || null;
export const layoutFor = (state, slotId, device) => state?.layouts?.[slotId]?.[device] || null;
export const bindingFor = (state, slotId) => state?.bindings?.[slotId] || null;
export const planById = (state, slotId, planId) =>
  bindingFor(state, slotId)?.plans?.find(plan => plan.bindingPlanId === planId) || null;
export const latestPlanFor = (state, slotId) => {
  const binding = bindingFor(state, slotId);
  return binding?.plans?.at(-1) || null;
};
// Reducer-owned arrays are immutable; repeated slot lookups share their first-match index.
const assetIndexes = new WeakMap();
export function assetById(assets, assetId) {
  if (!Array.isArray(assets) || !assetId) return null;
  let index = assetIndexes.get(assets);
  if (!index) {
    index = new Map();
    for (const asset of assets) {
      if (asset != null && !index.has(asset.assetId)) index.set(asset.assetId, asset);
    }
    assetIndexes.set(assets, index);
  }
  return index.get(assetId) || null;
}
export const assetsForRole = (assets, predicate) => (Array.isArray(assets) ? assets : []).filter(predicate);

// Used for one export or render pass. Never reuse eligibility across edits or distinct saved assets.
export function memoizeAssetCheck(check) {
  const cache = new Map();
  return (asset, role, kind) => {
    let results = cache.get(asset);
    if (!results) cache.set(asset, (results = new Map()));
    const key = `${kind}:${role}`;
    if (!results.has(key)) results.set(key, check(asset, role, kind));
    return results.get(key);
  };
}
