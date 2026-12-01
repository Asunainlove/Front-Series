import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import Aurora from '../../content/Backgrounds/Aurora/Aurora.jsx';
import FluidGlass from '../../content/Components/FluidGlass/FluidGlass.jsx';
import Lanyard from '../../content/Components/Lanyard/Lanyard.jsx';

const components = { Aurora, FluidGlass, Lanyard };
const mounted = new Map();
const watchedEvents = new Set([
  'pointermove', 'pointerdown', 'pointerup', 'pointercancel', 'pointerleave',
  'visibilitychange', 'webglcontextlost', 'webglcontextrestored',
  'touchstart', 'touchmove', 'touchend', 'touchcancel'
]);
const glMethods = [
  'createProgram', 'deleteProgram', 'createShader', 'deleteShader',
  'createBuffer', 'deleteBuffer', 'createVertexArray', 'deleteVertexArray',
  'createTexture', 'deleteTexture', 'createFramebuffer', 'deleteFramebuffer'
];
const resourceTypes = ['Program', 'Shader', 'Buffer', 'VertexArray', 'Texture', 'Framebuffer'];
let stats;
let installed = false;

function snapshot() {
  return {
    gl: { ...stats.gl },
    liveResources: Object.fromEntries(
      Object.entries(stats.liveResources).map(([name, handles]) => [name, [...handles.values()]])
    ),
    raf: {
      scheduled: stats.raf.scheduled,
      cancelled: stats.raf.cancelled,
      pending: stats.raf.pending.size
    },
    observers: Object.fromEntries(
      Object.entries(stats.observers).map(([name, value]) => [name, { ...value }])
    ),
    listeners: {
      added: stats.listeners.added,
      removed: stats.listeners.removed,
      active: stats.listeners.active.size,
      activeDetails: [...stats.listeners.details.values()]
    }
  };
}

export function installResourceCleanupInstrumentation() {
  if (installed) return snapshot();
  installed = true;
  stats = {
    gl: Object.fromEntries(glMethods.map(method => [method, 0])),
    liveResources: Object.fromEntries(resourceTypes.map(type => [type, new Map()])),
    nextResourceId: 0,
    raf: { scheduled: 0, cancelled: 0, pending: new Set() },
    observers: {},
    listeners: { added: 0, removed: 0, active: new Set(), details: new Map() }
  };

  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2');
  if (!gl) throw new Error('WebGL2 is unavailable in the cleanup test browser');
  for (const method of glMethods) {
    let owner = Object.getPrototypeOf(gl);
    while (owner && !Object.hasOwn(owner, method)) owner = Object.getPrototypeOf(owner);
    const descriptor = owner && Object.getOwnPropertyDescriptor(owner, method);
    if (!descriptor || typeof descriptor.value !== 'function') throw new Error(`Cannot instrument WebGL2.${method}`);
    Object.defineProperty(owner, method, {
      ...descriptor,
      value(...args) {
        const result = descriptor.value.apply(this, args);
        stats.gl[method]++;
        const type = method.slice(6);
        if (method.startsWith('create') && result) {
          const stack = new Error().stack?.split('\n').slice(2, 7).join(' <- ') || 'unknown allocation site';
          stats.liveResources[type].set(result, { id: ++stats.nextResourceId, stack });
        } else if (method.startsWith('delete')) {
          stats.liveResources[type].delete(args[0]);
        }
        return result;
      }
    });
  }

  const requestFrame = window.requestAnimationFrame.bind(window);
  const cancelFrame = window.cancelAnimationFrame.bind(window);
  window.requestAnimationFrame = callback => {
    let id;
    id = requestFrame(time => {
      stats.raf.pending.delete(id);
      callback(time);
    });
    stats.raf.pending.add(id);
    stats.raf.scheduled++;
    return id;
  };
  window.cancelAnimationFrame = id => {
    if (stats.raf.pending.delete(id)) stats.raf.cancelled++;
    return cancelFrame(id);
  };

  const targetIds = new WeakMap();
  const listenerIds = new WeakMap();
  let nextIdentity = 0;
  const identity = (map, value) => {
    if (!map.has(value)) map.set(value, ++nextIdentity);
    return map.get(value);
  };
  const originalAdd = EventTarget.prototype.addEventListener;
  const originalRemove = EventTarget.prototype.removeEventListener;
  const trackedTarget = (target, type) =>
    watchedEvents.has(type) &&
    (target === window || target === document || target === document.documentElement || target instanceof HTMLCanvasElement);
  EventTarget.prototype.addEventListener = function (type, listener, options) {
    if (listener && trackedTarget(this, type)) {
      const key = `${identity(targetIds, this)}:${type}:${identity(listenerIds, listener)}`;
      if (!stats.listeners.active.has(key)) {
        stats.listeners.active.add(key);
        const targetName = this === window ? 'window' : this === document ? 'document' : this === document.documentElement ? 'documentElement' : 'canvas';
        stats.listeners.details.set(key, `${targetName}:${type}`);
        stats.listeners.added++;
      }
    }
    return originalAdd.call(this, type, listener, options);
  };
  EventTarget.prototype.removeEventListener = function (type, listener, options) {
    if (listener && trackedTarget(this, type)) {
      const key = `${identity(targetIds, this)}:${type}:${identity(listenerIds, listener)}`;
      if (stats.listeners.active.delete(key)) {
        stats.listeners.details.delete(key);
        stats.listeners.removed++;
      }
    }
    return originalRemove.call(this, type, listener, options);
  };

  for (const name of ['ResizeObserver', 'IntersectionObserver', 'MutationObserver']) {
    const Original = window[name];
    if (!Original) continue;
    const counts = (stats.observers[name] = { created: 0, disconnected: 0 });
    const disconnected = new WeakSet();
    window[name] = class extends Original {
      constructor(...args) {
        super(...args);
        counts.created++;
      }

      disconnect() {
        if (!disconnected.has(this)) {
          disconnected.add(this);
          counts.disconnected++;
        }
        return super.disconnect();
      }
    };
  }

  return snapshot();
}

export function primeResourceCleanupHarness() {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  root.render(null);
  root.unmount();
  host.remove();
}

export function getResourceCleanupSnapshot() {
  if (!stats) throw new Error('Resource cleanup instrumentation is not installed');
  return snapshot();
}

export function mountResourceCleanupFixture(id) {
  const Component = components[id];
  if (!Component || mounted.has(id)) throw new Error(`Invalid or duplicate cleanup fixture: ${id}`);
  const host = document.createElement('div');
  host.dataset.resourceCleanupHost = id;
  host.style.cssText = 'position:fixed;left:12px;top:12px;width:360px;height:260px;z-index:2147483647;opacity:0;pointer-events:none';
  document.body.appendChild(host);
  const root = createRoot(host);
  const props = {
    style: { width: '100%', height: '100%' },
    ...(id === 'Aurora' ? { intro: false } : {}),
    ...(id === 'Lanyard' ? { interactive: false, intro: false } : {})
  };
  root.render(createElement(Component, props));
  mounted.set(id, { root, host });
}

export function unmountResourceCleanupFixture(id) {
  const entry = mounted.get(id);
  if (!entry) throw new Error(`Cleanup fixture is not mounted: ${id}`);
  entry.root.unmount();
  entry.host.remove();
  mounted.delete(id);
}
