import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Bookmark } from 'lucide-react';
import { categoryNames, galleries, galleryPage } from './galleryCatalog.js';
import BitsSearchField from './BitsSearchField.jsx';
import GalleryCard from './GalleryCard.jsx';
import './gallery.css';

export default function ReferenceGallery({ kind, assets, favorites, send, onCompare, focusSourceId = '', libraryFull = false }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [page, setPage] = useState(0);
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const searchInput = useRef(null);
  const favoriteIds = useMemo(() => new Set(favorites), [favorites]);
  const collection = galleries[kind];
  const result = galleryPage(collection.entries, {
    query,
    category,
    page,
    favorites: onlyFavorites ? favoriteIds : null
  });
  useEffect(() => {
    if (!focusSourceId || !collection.entries.some(item => item.sourceId === focusSourceId)) return;
    setQuery(focusSourceId);
    setCategory('all');
    setOnlyFavorites(false);
    setPage(0);
  }, [collection, focusSourceId]);
  useEffect(() => {
    if (!focusSourceId || query !== focusSourceId || result.total !== 1) return;
    const card = [...document.querySelectorAll('.wb-gallery-card')].find(item => item.dataset.source === focusSourceId);
    card?.scrollIntoView({ block: 'center' });
  }, [focusSourceId, query, result.total]);
  function changeQuery(next) {
    setQuery(next);
    setPage(0);
  }
  function clearFilters() {
    changeQuery('');
    setCategory('all');
    setOnlyFavorites(false);
    searchInput.current?.focus();
  }
  return (
    <section className="wb-library" aria-label={kind === 'component' ? '组件画廊' : '动效画廊'}>
      <div className="wb-gallery-toolbar">
        <BitsSearchField
          ref={searchInput}
          className="wb-search"
          label="搜索目录"
          landmarkLabel="搜索素材目录"
          placeholder="搜索名称、分类或描述"
          value={query}
          onChange={changeQuery}
          shortcut
        />
        <select
          aria-label="目录分类"
          value={category}
          onChange={e => {
            setCategory(e.target.value);
            setPage(0);
          }}
        >
          <option value="all">全部分类</option>
          {collection.categories.map(v => (
            <option value={v} key={v}>
              {categoryNames[v] || v}
            </option>
          ))}
        </select>
        <button
          type="button"
          aria-pressed={onlyFavorites}
          onClick={() => {
            setOnlyFavorites(!onlyFavorites);
            setPage(0);
          }}
        >
          <Bookmark size={15} aria-hidden="true" /> 我的收藏 <b>{favoriteIds.size}</b>
        </button>
      </div>
      <div className="wb-gallery-pagination">
        <span role="status">
          {result.total
            ? `${result.start + 1}–${result.start + result.items.length} / ${result.total} 件素材`
            : '0 件素材'}
        </span>
        <div>
          <button
            type="button"
            aria-label="上一页"
            disabled={!result.current}
            onClick={() => setPage(result.current - 1)}
          >
            <ArrowLeft size={16} />
          </button>
          <span>
            {result.pages ? result.current + 1 : 0} / {result.pages}
          </span>
          <button
            type="button"
            aria-label="下一页"
            disabled={result.current + 1 >= result.pages}
            onClick={() => setPage(result.current + 1)}
          >
            <ArrowRight size={16} />
          </button>
        </div>
      </div>
      {result.items.length ? (
        <div className="wb-gallery-grid">
          {result.items.map(item => (
            <GalleryCard
              key={item.sourceId}
              item={item}
              savedAssets={assets}
              favorite={favoriteIds.has(item.sourceId)}
              onCompare={onCompare}
              send={send}
              libraryFull={libraryFull}
            />
          ))}
        </div>
      ) : (
        <div className="wb-gallery-empty">
          <p>{onlyFavorites ? '当前筛选下没有收藏的素材。' : '没有匹配的素材。'}</p>
          <button onClick={clearFilters}>查看全部素材</button>
        </div>
      )}
    </section>
  );
}
