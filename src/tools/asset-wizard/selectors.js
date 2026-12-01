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
export const assetById = (assets, assetId) =>
  (Array.isArray(assets) ? assets : []).find(asset => asset.assetId === assetId) || null;
export const assetsForRole = (assets, predicate) => (Array.isArray(assets) ? assets : []).filter(predicate);
