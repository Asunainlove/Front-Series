// Shipped as ordinary, editable JSX in the standalone app; it imports no workbench modules.
export const runtime = String.raw`import React, { createElement, lazy, Suspense, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import site from './site.json';
import implementations from './adapters.js';
import './styles.css';

const lazyImplementations = new Map();
function implementationFor(id) {
  if (!implementations[id]) return null;
  if (!lazyImplementations.has(id)) lazyImplementations.set(id, lazy(implementations[id]));
  return lazyImplementations.get(id);
}

class AssetErrorBoundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <div role="alert"><span>{this.props.name}加载失败。</span>
      <button type="button" onClick={() => window.location.reload()}>刷新后重试</button></div>;
  }
}

function LocalForm({ asset, pages, onNavigate }) {
  const search = asset.sourceId === 'local/search';
  const [submitted, setSubmitted] = useState('');
  const [notice, setNotice] = useState('');
  const matches = useMemo(() => {
    if (!submitted || !search) return [];
    const query = submitted.toLocaleLowerCase();
    const contains = name => name.toLocaleLowerCase().includes(query);
    return pages.filter(page => contains(page.name) || page.slots.some(slot => contains(slot.name)));
  }, [pages, search, submitted]);

  function submit(event) {
    event.preventDefault();
    if (search) setSubmitted(event.currentTarget.elements.entry.value.trim());
    else setNotice('预览：未发送订阅请求');
  }

  return <form onSubmit={submit}>
    <input required name="entry" type={search ? 'search' : 'email'} aria-label={search ? '搜索内容' : '电子邮箱'}
      placeholder={search ? asset.props.placeholder : 'name@example.com'}
      onChange={() => { setSubmitted(''); setNotice(''); }} />
    <button>{search ? '搜索' : asset.props.buttonText}</button>
    <small role="status">{search && submitted ? '找到 ' + matches.length + ' 个匹配页面' : notice}</small>
    {search && submitted && <div className="search-results" aria-label="页面搜索结果" role="region">
      <small>{matches.length ? '选择一个页面继续' : '没有匹配的页面'}</small>
      {matches.map(result => <button type="button" key={result.id} onClick={() => {
        setSubmitted(''); onNavigate(result.id);
      }}>{result.name}</button>)}
    </div>}
  </form>;
}

function renderAsset(asset, child, pages, onNavigate) {
  const id = asset.sourceId, props = asset.props;
  const Component = asset.renderable ? implementationFor(asset.assetId) : null;
  if (Component) {
    let content;
    if (child === undefined) content = createElement(Component, props);
    else if (asset.wraps) content = createElement(Component, props, child);
    else content = <div className="asset-motion"><aside className="asset-link"><b>{asset.name}</b>
      <span>此 registry 项没有 children 包装能力</span></aside>{child}</div>;
    return <AssetErrorBoundary name={asset.name}><Suspense fallback={<span role="status">正在加载 {asset.name}</span>}>
      {content}
    </Suspense></AssetErrorBoundary>;
  }
  if (id === 'local/heading') return <h2>{props.text}</h2>;
  if (id === 'local/search' || id === 'local/subscribe') return <LocalForm asset={asset} pages={pages} onNavigate={onNavigate} />;
  if (id === 'local/fade' || id === 'local/rise') return <div className={id === 'local/fade' ? 'motion-fade' : 'motion-rise'}
    style={{ '--time': props.durationMs + 'ms' }}>{child}</div>;
  if (asset.previewStatus === 'installable-link') return <aside className="asset-link"><b>{asset.name}</b>
    <span>{asset.renderable ? '已固定到 ' + asset.registryId + ' · 安装后渲染' : '此 registry 版本缺少完整的安全 props schema；请按官方文档补齐必需属性后再实现'}</span>
    <code>{asset.installCommand}</code>{child}</aside>;
  return null;
}

function slotStyle(box) {
  const style = {};
  for (const [device, prefix] of [['desktop', 'd'], ['tablet', 't'], ['phone', 'p']]) {
    for (const [key, value] of Object.entries(box[device])) style['--' + prefix + key] = value + '%';
  }
  return style;
}

function App() {
  const [index, setIndex] = useState(0);
  const page = site.pages[index];
  function navigate(id) {
    const next = site.pages.findIndex(item => item.id === id);
    if (next >= 0) setIndex(next);
  }
  return <><header><b>{site.name}</b><nav aria-label="页面">{site.pages.map((item, i) =>
    <button key={item.id} aria-current={index === i ? 'page' : undefined} onClick={() => setIndex(i)}>{item.name}</button>
  )}</nav></header>{page && <main><h1>{page.name}</h1><section className="board">{page.slots.map(slot => {
    const match = slot.render;
    return <div key={slot.id} style={slotStyle(slot.box)} className={'node' + (match ? '' : ' empty')}>
      {match ? match.animations.reduceRight((child, id) => renderAsset(site.assets[id], child, site.pages, navigate),
        renderAsset(site.assets[match.component], undefined, site.pages, navigate)) : slot.name + ' · 未绑定'}
    </div>;
  })}</section></main>}</>;
}

createRoot(document.getElementById('root')).render(<App />);
`;
