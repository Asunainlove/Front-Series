/* eslint-env node */
import path from 'node:path';
import { previewEntries } from '../src/tools/asset-wizard/previewEntries.generated.js';

// On recovery the browser needs a fresh URL for the same compiled module. Keep
// its default export and the CSS graph, even if Rollup shares its implementation.
export function previewRecoveryManifest() {
  const entries = new Map();
  let root;
  return {
    name: 'workbench-preview-recovery',
    apply: 'build',
    configResolved(config) {
      root = config.root;
    },
    buildStart() {
      entries.clear();
      for (const [id, relative] of Object.entries(previewEntries)) {
        const file = path.resolve(root, relative);
        entries.set(id, this.emitFile({ type: 'chunk', id: file, preserveSignature: 'strict' }));
      }
    },
    generateBundle(_, bundle) {
      function styles(file, seen = new Set(), css = new Set()) {
        const chunk = bundle[file];
        if (!chunk || chunk.type !== 'chunk' || seen.has(file)) return css;
        seen.add(file);
        for (const dep of chunk.imports) styles(dep, seen, css);
        for (const name of chunk.viteMetadata?.importedCss || []) css.add(name);
        return css;
      }
      const table = {};
      for (const [id, ref] of entries) {
        const file = this.getFileName(ref);
        if (!bundle[file]?.exports.includes('default')) this.error(`Missing preview export for ${id}`);
        table[id] = { file, css: [...styles(file)] };
      }
      this.emitFile({ type: 'asset', fileName: 'workbench-previews.json', source: JSON.stringify(table) });
    }
  };
}
