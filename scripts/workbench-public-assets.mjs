/* eslint-env node */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { componentMetadata } from '../src/constants/Information.js';
import { assemblyExamples } from '../src/tools/asset-wizard/exampleCatalog.js';
import { demoPhotos, galleryPoster } from '../src/tools/asset-wizard/workbenchMedia.js';

// Vite handles imported files. Only URL-addressed media needs to be emitted explicitly.
export function workbenchPublicAssets() {
  let root;
  return {
    name: 'front-series-public-media',
    apply: 'build',
    configResolved(config) {
      root = config.root;
    },
    async buildStart() {
      const files = new Set([
        ...Object.values(componentMetadata)
          .map(item => galleryPoster(item.videoUrl)?.slice(1))
          .filter(Boolean),
        ...assemblyExamples.map(item => `assets/workbench/${item.cover}`),
        ...demoPhotos.map(([file]) => `assets/demo/${file}`)
      ]);
      for (const fileName of files) {
        if (!/^assets\/(?:video|workbench|demo)\/[\w-]+\.(?:webp|svg)$/.test(fileName)) {
          this.error(`Unexpected standalone media path: ${fileName}`);
        }
        this.emitFile({ type: 'asset', fileName, source: await readFile(path.join(root, 'public', fileName)) });
      }
      this.emitFile({
        type: 'asset',
        fileName: 'licenses/react-bits.txt',
        source: await readFile(path.join(root, 'LICENSE.md'))
      });
    }
  };
}
