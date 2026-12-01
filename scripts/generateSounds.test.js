/* eslint-env node */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import prettier from 'prettier';
import test from 'node:test';
import { SOUNDS_BY_ID } from '../src/tools/sound-lab/sounds/catalog.js';
import { fileName, soundSource } from '../src/tools/sound-lab/export/code.js';
import { compileSoundEngineFile } from './soundCompiler.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function formattedSource(sound, typescript) {
  const extension = typescript ? 'ts' : 'js';
  const filename = path.join(ROOT, 'src', 'sounds', extension, `${fileName(sound)}.${extension}`);
  const options = (await prettier.resolveConfig(filename)) || {};
  return prettier.format(soundSource(sound, typescript), { ...options, filepath: filename });
}

test('JavaScript sound export matches the reviewed Dot golden', async () => {
  const expected = await readFile(new URL('./fixtures/sounds/dot.js', import.meta.url), 'utf8');
  assert.equal(await formattedSource(SOUNDS_BY_ID.dot, false), expected);
});

test('TypeScript sound export matches the reviewed sampled Pebble golden', async () => {
  const expected = await readFile(new URL('./fixtures/sounds/pebble.ts', import.meta.url), 'utf8');
  assert.equal(await formattedSource(SOUNDS_BY_ID.pebble, true), expected);
});

test('Oxc sound-engine build matches the checked-in JavaScript output and exports the TypeScript API', async () => {
  const source = path.join(ROOT, 'src/sounds/ts/react-bits-sound.ts');
  const destination = path.join(ROOT, 'src/sounds/js/react-bits-sound.js');
  const [expected, actual, typescript] = await Promise.all([
    readFile(destination, 'utf8'),
    compileSoundEngineFile(source, destination),
    readFile(source, 'utf8')
  ]);
  assert.equal(actual, expected);
  for (const name of ['renderSound', 'setSoundVolume', 'setSoundMuted', 'preloadSound', 'playSound', 'useSound']) {
    assert.match(typescript, new RegExp(`export (?:async )?function ${name}\\b`));
    assert.match(actual, new RegExp(`export (?:async )?function ${name}\\b`));
  }
  assert.doesNotMatch(actual, /:\s*(?:Recipe|Tune|RenderOptions)\b/);
});
