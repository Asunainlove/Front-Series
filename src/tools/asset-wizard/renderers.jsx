import { isValidElement, useEffect, useRef, useState } from 'react';
import { assemblyRecipe } from './assemblyRuntime.js';
import { LoadedAsset, PreviewBoundary } from './previewRenderers.jsx';
export { LoadedAsset, PreviewBoundary } from './previewRenderers.jsx';

function Unavailable({ name, reason }) {
  return <span role="status" className="wb-placeholder">{name} · 无法实时装配（{reason}）</span>;
}

// Mounted with a new key for each source stack or retry. Prop-only updates use the current locked values.
function LiveAssembly({ layers }) {
  const loaders = useRef(layers.map(({ recipe }) => recipe.load));
  const [modules, setModules] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    let mounted = true;
    Promise.all(loaders.current.map(load => load())).then(
      components => { if (mounted) setModules(components); },
      cause => { if (mounted) setError(cause); }
    );
    return () => { mounted = false; };
  }, []);
  if (error) throw error;
  if (!modules) return <span role="status">装配中…</span>;

  const description = layers.map(({ asset, recipe }) => [asset.name,
    asset.sourceVariant !== recipe.implementation && `${asset.sourceVariant} 分发（${recipe.implementation} 本地预览）`,
    recipe.note
  ].filter(Boolean).join(' · ')).join(' / ');
  const content = layers.reduceRight((child, { asset, recipe }, index) => (
    <LoadedAsset key={asset.assetId} Component={modules[index]} asset={asset} recipe={recipe}>{child}</LoadedAsset>
  ), undefined);
  return <div role="group" aria-label={description} title={description} style={{ position: 'relative', width: '100%', height: '100%' }}>{content}</div>;
}

function Assembly({ motions, component }) {
  const [attempt, setAttempt] = useState(0);
  const layers = [...motions.map(asset => ({ asset, recipe: assemblyRecipe(asset, 'animation') })),
    { asset: component, recipe: assemblyRecipe(component, 'component') }];
  const blocked = layers.find(({ recipe }) => !recipe.ready);
  if (blocked) return <Unavailable name={blocked.asset?.name || '绑定资产'} reason={blocked.recipe.reason} />;
  const key = JSON.stringify([attempt, ...layers.map(({ asset }) => [asset.assetId, asset.sourceId, asset.sourceVariant])]);
  return (
    <PreviewBoundary key={key} fallback={<button type="button" onClick={() => setAttempt(n => n + 1)}>装配失败 · 重试</button>}>
      <LiveAssembly layers={layers} />
    </PreviewBoundary>
  );
}

export function AssetComponent({ asset }) {
  return <Assembly component={asset} motions={[]} />;
}

export function AssetMotion({ asset, children }) {
  // Canvas expresses the saved preview plan as nested AssetMotion elements. Validate the entire slot before
  // importing any layer: a missing inner implementation must not mount the remaining effects.
  const motions = [asset];
  let leaf = children;
  while (isValidElement(leaf) && leaf.type === AssetMotion) {
    motions.push(leaf.props.asset);
    leaf = leaf.props.children;
  }
  return <Assembly component={isValidElement(leaf) && leaf.type === AssetComponent ? leaf.props.asset : null} motions={motions} />;
}
