import path from 'node:path';
import { fileURLToPath } from 'node:url';
import config from './vite.config.js';
import { workbenchPublicAssets } from './scripts/workbench-public-assets.mjs';

const workspaceHtml = path.resolve(fileURLToPath(new URL('./workspace.html', import.meta.url)));

// Serve the workbench as a standalone site, without the upstream documentation site's tracking or shell.
export default {
  ...config,
  cacheDir: 'node_modules/.vite-workspace',
  optimizeDeps: { entries: ['workspace.html'] },
  plugins: [...config.plugins, workbenchPublicAssets(), {
    name: 'front-series-workspace-index',
    enforce: 'post',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const url = new URL(req.url, 'http://localhost');
        if (url.pathname === '/' || /^\/asset-wizard\/?$/.test(url.pathname)) req.url = '/workspace.html' + url.search;
        next();
      });
    },
    generateBundle(_, bundle) {
      const entry = Object.values(bundle).find(
        asset => asset.type === 'asset' && asset.fileName === 'workspace.html' && asset.originalFileName && path.resolve(asset.originalFileName) === workspaceHtml
      );
      if (!entry || typeof entry.source !== 'string') {
        this.error(`Missing workspace HTML asset for ${workspaceHtml}`);
      }
      this.emitFile({ type: 'asset', fileName: 'index.html', source: entry.source });
    }
  }],
  build: {
    ...config.build,
    copyPublicDir: false,
    outDir: 'dist-workspace',
    rollupOptions: { ...config.build.rollupOptions, input: workspaceHtml }
  }
};
