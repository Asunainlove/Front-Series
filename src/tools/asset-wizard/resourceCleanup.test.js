import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { getAdapters } from './adapterRegistry.js';

const adapters = await Promise.all(
  getAdapters('component').map(async adapter => {
    const name = adapter.sourceId.split('/').at(-1);
    const url = new URL(`../../content/${adapter.sourceId}/${name}.jsx`, import.meta.url);
    return { ...adapter, source: await readFile(url, 'utf8') };
  })
);
const canvasAdapters = adapters.filter(adapter => /<canvas|createElement\(['"]canvas/.test(adapter.source));
const webglAdapters = canvasAdapters.filter(adapter => /getContext\(['"]webgl|WebGLRenderer|webgl2/i.test(adapter.source));

const oneShotListeners = new Map([
  ['Components/Folder|image|load|invalidate', "image.addEventListener('load', invalidate, { once: true })"]
]);

function listenerRegistrations(source) {
  return [...source.matchAll(/([\w$.]+)\.addEventListener\(\s*(['"])([^'"]+)\2\s*,\s*([\w$]+)/g)].map(
    ([, target, , event, handler]) => ({ target, event, handler })
  );
}

function hasListenerRemoval(source, { target, event, handler }) {
  return [
    `${target}.removeEventListener('${event}', ${handler}`,
    `${target}.removeEventListener("${event}", ${handler}`
  ].some(needle => source.includes(needle));
}

test('canvas adapter sources retain cleanup markers for frames, observers and named listeners', () => {
  assert.equal(canvasAdapters.length, 58, 'review the adapter inventory when this snapshot changes');
  assert.equal(webglAdapters.length, 43, 'review the WebGL inventory when this snapshot changes');

  for (const adapter of canvasAdapters) {
    const prefix = adapter.sourceId + ': ';
    assert.match(adapter.source, /return\s*\(\s*\)\s*=>/m, prefix + 'has an effect cleanup');
    if (/requestAnimationFrame\(/.test(adapter.source)) {
      assert.match(adapter.source, /cancelAnimationFrame\(/, prefix + 'cancels its animation frame');
    }
    for (const [, observer] of adapter.source.matchAll(/(?:const|let)\s+(\w+)\s*=\s*new ResizeObserver/g)) {
      assert.ok(adapter.source.includes(`${observer}.disconnect()`), prefix + `disconnects resize observer ${observer}`);
    }
    for (const [, observer] of adapter.source.matchAll(/(?:const|let)\s+(\w+)\s*=\s*new IntersectionObserver/g)) {
      assert.ok(adapter.source.includes(`${observer}.disconnect()`), prefix + `disconnects intersection observer ${observer}`);
    }

    for (const listener of listenerRegistrations(adapter.source)) {
      const key = [adapter.sourceId, listener.target, listener.event, listener.handler].join('|');
      const oneShot = oneShotListeners.get(key);
      assert.ok(
        hasListenerRemoval(adapter.source, listener) || (oneShot && adapter.source.includes(oneShot)),
        prefix + `removes ${listener.target}.${listener.event} (${listener.handler}) or records it as one-shot`
      );
    }
  }
});

test('WebGL and Three adapter sources include GPU release calls', () => {
  for (const adapter of webglAdapters) {
    const prefix = adapter.sourceId + ': ';
    if (/WebGLRenderer/.test(adapter.source)) {
      assert.match(adapter.source, /renderer\??\.dispose\(/, prefix + 'disposes the Three renderer');
      assert.match(adapter.source, /geometry\??\.dispose\(/, prefix + 'disposes Three geometry');
      assert.match(adapter.source, /material\??\.dispose\(/, prefix + 'disposes Three materials');
      assert.match(adapter.source, /texture\??\.dispose\(/, prefix + 'disposes Three textures');
    } else {
      assert.match(adapter.source, /gl\.delete(?:Program|Buffer|Texture|Framebuffer|VertexArray|Shader)\(/, prefix + 'deletes raw WebGL allocations');
    }
  }
});

test('high-cost preview cleanup snapshots keep their explicit GPU/media releases', () => {
  const snapshots = {
    'Backgrounds/Aurora': [
      'cancelAnimationFrame(raf)',
      'resizeObserver.disconnect()',
      'intersection.disconnect()',
      'gl.deleteProgram(program.program)',
      'gl.deleteBuffer(buffer)',
      'gl.deleteVertexArray(vao)'
    ],
    'Components/FluidGlass': [
      'cancelAnimationFrame(raf)',
      'resizeObserver.disconnect()',
      'intersection.disconnect()',
      'themeObserver.disconnect()',
      'releaseClip()',
      'gl.deleteProgram(entry.program)',
      'gl.deleteTexture(shadowMap)'
    ],
    'Components/Lanyard': [
      'cancelAnimationFrame(raf)',
      'resizeObserver.disconnect()',
      'intersectionObserver.disconnect()',
      'mesh.geometry?.dispose()',
      'material.dispose()',
      'texture.dispose()',
      'environment.dispose()',
      'renderer.dispose()'
    ]
  };

  for (const [sourceId, markers] of Object.entries(snapshots)) {
    const adapter = webglAdapters.find(item => item.sourceId === sourceId);
    assert.ok(adapter, `${sourceId} remains a live WebGL preview adapter`);
    for (const marker of markers) assert.ok(adapter.source.includes(marker), `${sourceId} cleanup retains ${marker}`);
  }
});

test('high-cost WebGL source snapshots require cleanup review when upstream files change', () => {
  const snapshots = {
    'Backgrounds/Aurora': 'bd465a31d1104d2fc383e77b48fecbebce91532ed6aabf2000db5e959f219867',
    'Components/FluidGlass': '54f05ea86c98a9c2e4c1b23f43aed53fa35d34b3f67c5194533d497a19e1a2ce',
    'Components/Lanyard': 'c5d3750b82111c400c8b1ae564fafee71f43012fbf86e2001aa4ff2d7912ed4c'
  };

  for (const [sourceId, expected] of Object.entries(snapshots)) {
    const adapter = adapters.find(item => item.sourceId === sourceId);
    assert.ok(adapter, `${sourceId} remains a live preview adapter`);
    const normalizedSource = adapter.source.replace(/\r\n/g, '\n');
    const actual = createHash('sha256').update(normalizedSource).digest('hex');
    assert.equal(
      actual,
      expected,
      `${sourceId} changed; review mount/unmount resource cleanup before updating this source snapshot`
    );
  }
});
