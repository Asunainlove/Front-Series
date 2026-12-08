import { references } from './catalog.js';
import { componentMetadata } from '../../constants/Information.js';
import { galleryPoster } from './workbenchMedia.js';

export const PAGE_SIZE = 6;
export const categoryNames = {
  Animations: '互动动效',
  Backgrounds: '背景',
  Components: '界面组件',
  TextAnimations: '文字动效',
  Micro: '微交互'
};
const highlights = {
  component: [
    'Backgrounds/Iridescence',
    'TextAnimations/GradientText',
    'Components/TiltedCard',
    'Micro/SquishSwitch',
    'Backgrounds/Aurora',
    'Animations/StarBorder'
  ],
  animation: [
    'Animations/ElectricBorder',
    'Animations/BlobCursor',
    'Animations/Magnet',
    'Animations/GlareHover',
    'Animations/ClickSpark',
    'Animations/AnimatedContent'
  ]
};

// Browsing metadata belongs to the gallery, not to the saved asset or its manifest.
function buildCollection(kind) {
  const entries = references
    .filter(item => item.kind === kind && Object.hasOwn(componentMetadata, item.sourceId))
    .map(item => {
      const { description, videoUrl } = componentMetadata[item.sourceId];
      return {
        ...item,
        description,
        poster: galleryPoster(videoUrl),
        searchText: [item.name, item.sourceId, description, categoryNames[item.category]].join(' ').toLowerCase()
      };
    });
  const order = new Map(highlights[kind].map((id, i) => [id, i]));
  entries.sort((a, b) => (order.get(a.sourceId) ?? order.size) - (order.get(b.sourceId) ?? order.size));
  return { entries, categories: [...new Set(entries.map(item => item.category))].sort() };
}
export const galleries = { component: buildCollection('component'), animation: buildCollection('animation') };

export function galleryPage(entries, { query = '', category = 'all', favorites, page = 0 } = {}) {
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const results = entries.filter(
    item =>
      (category === 'all' || item.category === category) &&
      (!favorites || favorites.has(item.sourceId)) &&
      terms.every(term => item.searchText.includes(term))
  );
  const pages = Math.ceil(results.length / PAGE_SIZE);
  const current = Math.max(0, Math.min(Number.isFinite(page) ? Math.trunc(page) : 0, pages - 1));
  const start = current * PAGE_SIZE;
  return { items: results.slice(start, start + PAGE_SIZE), total: results.length, pages, current, start };
}
