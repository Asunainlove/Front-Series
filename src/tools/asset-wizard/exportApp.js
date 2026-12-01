import { responsiveBoardCss } from './deviceFrames.js';
import { installer } from './installerTemplate.js';
import { getAdapter } from './adapterRegistry.js';
import { resolve } from './model.js';
import { sourceRecordAt } from './sources.js';
import { buildInstallPlan, packageDependencies } from './installPlan.js';

const json = v => JSON.stringify(v, null, 2);
const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
})[char]);
const BUILD_TOOLCHAIN = { vite: '8.4.0', '@vitejs/plugin-react': '6.3.0', tailwindcss: '4.3.5' };
const css = `*{box-sizing:border-box}body{margin:0;background:#10141c;color:#edf2fa;font:16px system-ui}header,nav{display:flex;align-items:center;gap:1rem;flex-wrap:wrap}header{padding:1rem 4vw;border-bottom:1px solid #394358}button,input{font:inherit;border:1px solid #55617c;border-radius:.45rem;padding:.4rem .7rem;background:#222c3e;color:inherit}button{cursor:pointer}form{display:flex;align-items:center;gap:.5rem;flex-wrap:wrap}form input{flex:1 1 12rem;min-width:0}form small{flex-basis:100%}.search-results{display:flex;flex-basis:100%;align-items:center;gap:.4rem;flex-wrap:wrap;padding:.5rem 0}.search-results small{flex-basis:auto;color:#aeb9cb}.search-results button{font-size:.85rem}button[aria-current=page]{background:#bec7ff;color:#172039}main{padding:0 4vw}header>b,header>nav,header>nav>button,main>h1{min-width:0;max-width:100%;overflow-wrap:anywhere}section.board{position:relative}${responsiveBoardCss('section.board')}.node{position:absolute;overflow:auto;padding:.3rem;left:var(--dx);top:var(--dy);width:var(--dw);height:var(--dh)}.empty{border:1px dashed #73829c}.motion-fade{animation:fade var(--time) both}.motion-rise{animation:rise var(--time) both}@keyframes fade{from{opacity:0}}@keyframes rise{from{transform:translateY(10px)}}@media(max-width:900px){.node{left:var(--tx);top:var(--ty);width:var(--tw);height:var(--th)}}@media(max-width:600px){.node{left:var(--px);top:var(--py);width:var(--pw);height:var(--ph)}}@media(prefers-reduced-motion:reduce){.motion-fade,.motion-rise{animation:none}}`;
const runtime = `import React,{createElement,lazy,Suspense,useState} from 'react';
import {createRoot} from 'react-dom/client';
import site from './site.json';
import implementations from './adapters.js';
import './styles.css';
const lazyImplementations=new Map();
function implementationFor(id){if(!implementations[id])return null;if(!lazyImplementations.has(id))lazyImplementations.set(id,lazy(implementations[id]));return lazyImplementations.get(id)}
class AssetErrorBoundary extends React.Component{constructor(props){super(props);this.state={failed:false}}static getDerivedStateFromError(){return {failed:true}}render(){return this.state.failed?<div role="alert"><span>{this.props.name}加载失败。</span><button type="button" onClick={()=>window.location.reload()}>刷新后重试</button></div>:this.props.children}}
function LocalForm({asset,pages,onNavigate}){const [notice,setNotice]=useState('');const [submitted,setSubmitted]=useState('');const search=asset.sourceId==='local/search';const matches=search&&submitted?pages.filter(page=>[page.name,...page.slots.map(slot=>slot.name)].some(text=>text.toLocaleLowerCase().includes(submitted.toLocaleLowerCase()))):[];return <form onSubmit={e=>{e.preventDefault();const input=e.currentTarget.elements.entry.value.trim();if(search){setSubmitted(input);const found=pages.filter(page=>[page.name,...page.slots.map(slot=>slot.name)].some(text=>text.toLocaleLowerCase().includes(input.toLocaleLowerCase())));setNotice(input?'找到 '+found.length+' 个匹配页面':'')}else setNotice('预览：未发送订阅请求')}}><input required name="entry" type={search?'search':'email'} aria-label={search?'搜索内容':'电子邮箱'} placeholder={search?asset.props.placeholder:'name@example.com'}/><button>{search?'搜索':asset.props.buttonText}</button><small role="status">{notice}</small>{search&&submitted&&<div className="search-results" aria-label="页面搜索结果" role="region"><small>{matches.length?'选择一个页面继续':'没有匹配的页面'}</small>{matches.map(result=><button type="button" key={result.id} onClick={()=>{onNavigate(result.id);setSubmitted('')}}>{result.name}</button>)}</div>}</form>}
function renderAsset(asset,child,pages,onNavigate){const id=asset.sourceId,p=asset.props,C=asset.renderable?implementationFor(asset.assetId):null;if(C){let content;if(child===undefined)content=createElement(C,p);else if(asset.wraps)content=createElement(C,{...p,children:child});else content=<div className="asset-motion"><aside className="asset-link"><b>{asset.name}</b><span>此 registry 项没有 children 包装能力</span></aside>{child}</div>;return <AssetErrorBoundary name={asset.name}><Suspense fallback={<span role="status">正在加载 {asset.name}</span>}>{content}</Suspense></AssetErrorBoundary>}if(id==='local/heading')return <h2>{p.text}</h2>;if(id==='local/search'||id==='local/subscribe')return <LocalForm asset={asset} pages={pages} onNavigate={onNavigate}/>;if(id==='local/fade'||id==='local/rise')return <div className={id==='local/fade'?'motion-fade':'motion-rise'} style={{'--time':p.durationMs+'ms'}}>{child}</div>;if(asset.previewStatus==='installable-link')return <aside className="asset-link"><b>{asset.name}</b><span>{asset.renderable?'已固定到 '+asset.registryId+' · 安装后渲染':'此 registry 版本缺少完整的安全 props schema；请按官方文档补齐必需属性后再实现'}</span><code>{asset.installCommand}</code>{child}</aside>;return null}
function App(){const [index,setIndex]=useState(0),page=site.pages[index];const navigate=id=>{const next=site.pages.findIndex(item=>item.id===id);if(next>=0)setIndex(next)};return <><header><b>{site.name}</b><nav aria-label="页面">{site.pages.map((p,i)=><button key={p.id} aria-current={index===i?'page':undefined} onClick={()=>setIndex(i)}>{p.name}</button>)}</nav></header>{page&&<main><h1>{page.name}</h1><section className="board">{page.slots.map(slot=>{const style={};for(const [d,prefix] of [['desktop','d'],['tablet','t'],['phone','p']])for(const [key,val] of Object.entries(slot.box[d]))style['--'+prefix+key]=val+'%';const match=slot.render;return <div key={slot.id} style={style} className={'node'+(match?'':' empty')}>{match?match.animations.reduceRight((child,id)=>renderAsset(site.assets[id],child,site.pages,navigate),renderAsset(site.assets[match.component],undefined,site.pages,navigate)):slot.name+' · 未绑定'}</div>})}</section></main>}</>}
createRoot(document.getElementById('root')).render(<App/>);`;
// Stringified into an independent Node script. All IDs/paths originate in our audited registry;
// URLs supplied by imported projects never reach fetch or the filesystem.
export function appFiles(state) {
  const assets = {},
    used = new Map();
  const animationIds = new Set(state.animationAssets.map(asset => asset.assetId));
  const pages = state.pages.map(page => ({
    ...page,
    slots: page.slots.map(slot => {
      const match = resolve(state, slot);
      if (match)
        for (const asset of [match.component, ...match.animations]) {
          const source = sourceRecordAt(asset.sourceId, asset.sourceVariant, asset.sourceSnapshot);
          const adapter = getAdapter(asset.sourceId);
          const renderable =
            asset.sourceId.startsWith('local/') ||
            Boolean(adapter && asset.sourceVariant === 'JS-CSS') ||
            source?.schema?.complete === true;
          assets[asset.assetId] = {
            name: asset.name,
            assetId: asset.assetId,
            sourceId: asset.sourceId,
            kind: animationIds.has(asset.assetId) ? 'animation' : 'component',
            props: asset.props,
            registryId: asset.registryId,
            installCommand: asset.installCommand,
            previewStatus: asset.previewStatus,
            renderable,
            wraps: adapter ? adapter.wraps === true : source?.schema?.wraps === true
          };
          if (source?.entry && renderable) used.set(asset.assetId, { ...source, assetId: asset.assetId });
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
  const selected = [...used.values()];
  const installed = new Map(buildInstallPlan(selected).map(record => [record.registryId, record]));
  const deps = packageDependencies(installed.values(), { react: '19.1.1', 'react-dom': '19.1.1' });
  const imports = selected.map(
    record => JSON.stringify(record.assetId) + ':()=>import(' + JSON.stringify('./vendor/' + record.registryId + '/' + record.entry) + ')'
  );
  const usesTailwind = [...installed.values()].some(record => record.sourceVariant.endsWith('-TW'));
  const devDependencies = { vite: BUILD_TOOLCHAIN.vite, '@vitejs/plugin-react': BUILD_TOOLCHAIN['@vitejs/plugin-react'] };
  if (usesTailwind) {
    devDependencies['@tailwindcss/vite'] = BUILD_TOOLCHAIN.tailwindcss;
    devDependencies.tailwindcss = BUILD_TOOLCHAIN.tailwindcss;
  }
  const config = usesTailwind
    ? "import {defineConfig} from 'vite';import react from '@vitejs/plugin-react';import tailwindcss from '@tailwindcss/vite';export default defineConfig({plugins:[react(),tailwindcss()],base:'./'});"
    : "import {defineConfig} from 'vite';import react from '@vitejs/plugin-react';export default defineConfig({plugins:[react()],base:'./'});";
  return {
    'app/package.json': json({
      name: 'workbench-assembly',
      version: '1.0.0',
      private: true,
      type: 'module',
      scripts: { assets: 'node install-assets.mjs', dev: 'vite --host 127.0.0.1', build: 'vite build' },
      dependencies: deps,
      devDependencies
    }),
    'app/vite.config.js': config,
    'app/index.html':
      '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + escapeHtml(state.project.name || '设计装配') + ' · Front-Series</title><body><div id="root"></div><script type="module" src="/src/main.jsx"></script></body></html>',
    'app/install-assets.mjs':
      '// Requires Node 22 or later. No postinstall side effects.\nawait (' +
      installer +
      ')(' +
      json(
        [...installed.values()].map(
          ({
            registryId,
            sourceId,
            sourceVariant,
            sourceVersion,
            title,
            entry,
            dependencies,
            registryDependencies,
            pinnedUrl,
            registryUrl,
            integrity
          }) => ({
            registryId,
            sourceId,
            sourceVariant,
            sourceVersion,
            title,
            entry,
            dependencies,
            registryDependencies,
            pinnedUrl,
            registryUrl,
            integrity
          })
        )
      ) +
      ');\n',
    'app/src/adapters.js':
      'export default {' + imports.join(',') + '};\n',
    'app/src/styles.css': (usesTailwind ? '@import "tailwindcss";\n' : '') + css,
    'app/src/main.jsx': runtime,
    'app/src/site.json': json({ name: state.project.name, pages, assets })
  };
}
