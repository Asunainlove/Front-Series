/* eslint-env node */
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { publishWorkspaceEntry } from './buildWorkspace.mjs';

test('standalone workspace entry stays free of upstream analytics and remote script tags', async () => {
  const source = await readFile(new URL('../workspace.html', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /googletagmanager|google-analytics|gtag\s*\(/i);
  assert.doesNotMatch(source, /<script[^>]+src="https?:/i);
});

test('publishes the standalone HTML as the only canonical root entry', async t => {
  const outDir = await mkdtemp(path.join(os.tmpdir(), 'front-series-build-entry-'));
  t.after(() => rm(outDir, { recursive: true, force: true }));
  const html = '<!doctype html><title>Workbench</title>';
  await writeFile(path.join(outDir, 'workspace.html'), html);
  await writeFile(path.join(outDir, 'index.html'), html);
  await writeFile(path.join(outDir, 'assets.js'), 'export {}');

  const published = await publishWorkspaceEntry(outDir);

  assert.equal(path.basename(published), 'index.html');
  assert.equal(await readFile(published, 'utf8'), '<!doctype html><title>Workbench</title>');
  assert.deepEqual((await readdir(outDir)).sort(), ['assets.js', 'index.html']);
});

test('does not publish an index when Vite failed to emit the workspace entry', async t => {
  const outDir = await mkdtemp(path.join(os.tmpdir(), 'front-series-build-entry-missing-'));
  t.after(() => rm(outDir, { recursive: true, force: true }));
  await assert.rejects(publishWorkspaceEntry(outDir), /did not emit both the source .*workspace\.html and canonical entry .*index\.html/);
  assert.deepEqual(await readdir(outDir), []);
});


test('refuses to remove the source when the emitted canonical HTML was altered', async t => {
  const outDir = await mkdtemp(path.join(os.tmpdir(), 'front-series-build-entry-mismatch-'));
  t.after(() => rm(outDir, { recursive: true, force: true }));
  await writeFile(path.join(outDir, 'workspace.html'), '<title>source</title>');
  await writeFile(path.join(outDir, 'index.html'), '<title>different</title>');

  await assert.rejects(publishWorkspaceEntry(outDir), /do not match/);
  assert.equal(await readFile(path.join(outDir, 'workspace.html'), 'utf8'), '<title>source</title>');
});
