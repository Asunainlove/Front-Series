import { Component, createElement } from 'react';
import { getAdapter } from './adapterRegistry.js';
import { LOCAL } from './assetDomain.js';

export class PreviewBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFailure?.(); }
  render() {
    if (this.state.failed) return this.props.fallback ?? <span role="status">此组件未能渲染。</span>;
    return this.props.children;
  }
}

export function LoadedAsset({ Component: Asset, asset, children, recipe }) {
  if (recipe && !recipe.ready) return <span role="status">{recipe.reason}</span>;
  let props = recipe ? recipe.props : asset.props;
  if (recipe?.cardImages) {
    props = { ...props, cards: recipe.cardImages.map(photo => <img key={photo.src} src={photo.src} alt={photo.alt} draggable={false} />) };
  }
  if (Object.hasOwn(LOCAL, asset.sourceId)) return <Asset asset={{ sourceId: asset.sourceId, props }}>{children}</Asset>;
  // Candidate editors supply adapter fields. Final assembly supplies the selected variant's checked recipe.
  if (!recipe && !getAdapter(asset.sourceId)) return null;
  return children === undefined ? createElement(Asset, props) : createElement(Asset, props, children);
}
