import { readFile } from 'node:fs/promises';
import prettier from 'prettier';
import { transformWithOxc } from 'vite';

function spaced(code) {
  return code
    .split('\n')
    .map((line, index, lines) =>
      index > 0 &&
      lines[index - 1].trim() !== '' &&
      (/^(const|let|export|function|async|import)\b/.test(line) || /^'use \w+';$/.test(lines[index - 1])) &&
      !(/^import\b/.test(line) && /^import\b/.test(lines[index - 1]))
        ? `\n${line}`
        : line
    )
    .join('\n');
}

export async function compileSoundEngine(source, sourceFilename, outputFilename = sourceFilename) {
  const { code } = await transformWithOxc(source, sourceFilename, { lang: 'ts', target: 'es2020' });
  const config = (await prettier.resolveConfig(outputFilename)) || {};
  return prettier.format(spaced(code), { ...config, filepath: outputFilename });
}

export async function compileSoundEngineFile(sourceFilename, outputFilename = sourceFilename) {
  return compileSoundEngine(await readFile(sourceFilename, 'utf8'), sourceFilename, outputFilename);
}
