import { responsiveBoardCss } from './deviceFrames.js';
import { installer } from './installerTemplate.js';
import { projectApplication } from './exportProjection.js';
import { runtime } from './exportRuntimeTemplate.js';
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
export const EXPORTED_NODE_MIN = '22.12.0';
const css = `*{box-sizing:border-box}body{margin:0;background:#10141c;color:#edf2fa;font:16px system-ui}header,nav{display:flex;align-items:center;gap:1rem;flex-wrap:wrap}header{padding:1rem 4vw;border-bottom:1px solid #394358}button,input{font:inherit;border:1px solid #55617c;border-radius:.45rem;padding:.4rem .7rem;background:#222c3e;color:inherit}button{cursor:pointer}form{display:flex;align-items:center;gap:.5rem;flex-wrap:wrap}form input{flex:1 1 12rem;min-width:0}form small{flex-basis:100%}.search-results{display:flex;flex-basis:100%;align-items:center;gap:.4rem;flex-wrap:wrap;padding:.5rem 0}.search-results small{flex-basis:auto;color:#aeb9cb}.search-results button{font-size:.85rem}button[aria-current=page]{background:#bec7ff;color:#172039}main{padding:0 4vw}header>b,header>nav,header>nav>button,main>h1{min-width:0;max-width:100%;overflow-wrap:anywhere}section.board{position:relative}${responsiveBoardCss('section.board')}.node{position:absolute;overflow:auto;padding:.3rem;left:var(--dx);top:var(--dy);width:var(--dw);height:var(--dh)}.empty{border:1px dashed #73829c}.motion-fade{animation:fade var(--time) both}.motion-rise{animation:rise var(--time) both}@keyframes fade{from{opacity:0}}@keyframes rise{from{transform:translateY(10px)}}@media(max-width:900px){.node{left:var(--tx);top:var(--ty);width:var(--tw);height:var(--th)}}@media(max-width:600px){.node{left:var(--px);top:var(--py);width:var(--pw);height:var(--ph)}}@media(prefers-reduced-motion:reduce){.motion-fade,.motion-rise{animation:none}}`;
export function appFiles(state) {
  const { site, selected } = projectApplication(state);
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
      engines: { node: '>=' + EXPORTED_NODE_MIN },
      scripts: { assets: 'node install-assets.mjs', dev: 'vite --host 127.0.0.1', build: 'vite build' },
      dependencies: deps,
      devDependencies
    }),
    'app/vite.config.js': config,
    'app/index.html':
      '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + escapeHtml(state.project.name || '设计装配') + ' · Front-Series</title><body><div id="root"></div><script type="module" src="/src/main.jsx"></script></body></html>',
    'app/install-assets.mjs':
      `// Requires Node ${EXPORTED_NODE_MIN} or later. No postinstall side effects.\nawait (` +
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
    'app/src/site.json': json(site)
  };
}
