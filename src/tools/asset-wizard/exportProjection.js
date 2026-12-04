import { getAdapter } from './adapterRegistry.js';
import { compatible } from './assetDomain.js';
import { withAuthoredContent } from './authoredContent.js';
import { resolve } from './model.js';
import { memoizeAssetCheck } from './selectors.js';
import { sourceRecordAt } from './sources.js';

export function projectApplication(state) {
  const assets = {};
  const selected = [];
  const fits = memoizeAssetCheck(compatible);

  function register(asset, kind) {
    if (Object.hasOwn(assets, asset.assetId)) return;
    const source = sourceRecordAt(asset.sourceId, asset.sourceVariant, asset.sourceSnapshot);
    const adapter = asset.sourceVariant === 'JS-CSS' && getAdapter(asset.sourceId);
    const renderable = asset.sourceId.startsWith('local/') || Boolean(adapter) || source?.schema?.complete === true;
    assets[asset.assetId] = {
      name: asset.name,
      assetId: asset.assetId,
      sourceId: asset.sourceId,
      kind,
      props: withAuthoredContent(asset.sourceId, asset.props),
      registryId: asset.registryId,
      installCommand: asset.installCommand,
      previewStatus: asset.previewStatus,
      renderable,
      wraps: adapter ? adapter.wraps === true : source?.schema?.wraps === true
    };
    if (source?.entry && renderable) selected.push({ ...source, assetId: asset.assetId });
  }

  const pages = state.pages.map(page => ({
    ...page,
    slots: page.slots.map(slot => {
      const match = resolve(state, slot, fits);
      if (match) {
        register(match.component, 'component');
        for (const asset of match.animations) register(asset, 'animation');
      }
      return {
        id: slot.id,
        name: slot.name,
        box: state.layouts[slot.id],
        render: match
          ? { component: match.component.assetId, animations: match.animations.map(asset => asset.assetId) }
          : null
      };
    })
  }));
  return { site: { name: state.project.name, pages, assets }, selected };
}
