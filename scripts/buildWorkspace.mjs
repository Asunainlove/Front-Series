/* eslint-env node */
import { readFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
const defaultOutDir = path.join(root, 'dist-workspace');

export async function publishWorkspaceEntry(outDir = defaultOutDir) {
  const source = path.join(outDir, 'workspace.html');
  const target = path.join(outDir, 'index.html');
  let original;
  let published;
  try {
    [original, published] = await Promise.all([readFile(source), readFile(target)]);
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw Error(`Workspace build did not emit both the source ${source} and canonical entry ${target}.`);
    }
    throw error;
  }
  if (!original.equals(published)) throw Error('Workspace HTML source and emitted index.html do not match; refusing to publish.');
  await unlink(source);
  return target;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await build({ configFile: path.join(root, 'vite.workspace.config.js') });
  await publishWorkspaceEntry(defaultOutDir);
  console.log('Published standalone workbench entry: dist-workspace/index.html');
}
