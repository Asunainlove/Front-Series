import react from '@vitejs/plugin-react';
import { previewRecoveryManifest } from './scripts/workbench-preview-build.mjs';
import { workbenchHistory } from './local-git-service/vitePlugin.js';
import { workspaceService } from './workspace-service/vitePlugin.js';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';
import safeParser from 'postcss-safe-parser';

import { fileURLToPath } from 'url';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const htmlEntries = { index: 'index.html', 'studio-frame': 'studio-frame.html', 'shape-frame': 'shape-frame.html' };

export default defineConfig({
  plugins: [react(), tailwindcss(), workbenchHistory(), workspaceService(), previewRecoveryManifest()],
  optimizeDeps: { entries: Object.values(htmlEntries) },
  server: {
    hmr: true,
    watch: {
      ignored: ['**/public/r/**', '**/public/og/**', '**/dist-*/**', '**/workbench-exports/**']
    }
  },
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: {
      '@': '/src',
      '@utils': path.resolve(__dirname, 'src/utils'),
      '@content': path.resolve(__dirname, 'src/content'),
      '@tailwind': path.resolve(__dirname, 'src/tailwind'),
      '@ts-default': path.resolve(__dirname, 'src/ts-default'),
      '@ts-tailwind': path.resolve(__dirname, 'src/ts-tailwind'),
      'react-virtualized': 'react-virtualized/dist/commonjs'
    }
  },
  css: {
    postcss: {
      parser: safeParser
    }
  },
  assetsInclude: ['**/*.glb'],
  build: {
    rollupOptions: {
      input: Object.fromEntries(Object.entries(htmlEntries).map(([name, file]) => [name, path.resolve(__dirname, file)])),
      onwarn(warning, warn) {
        if (warning.code === 'MODULE_LEVEL_DIRECTIVE' && warning.message.includes('use client')) return;
        warn(warning);
      }
    }
  }
});
