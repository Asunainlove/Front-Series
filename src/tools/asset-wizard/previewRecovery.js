// Only called after a real import rejects. The normal path retains Vite's
// literal dynamic imports, preload handling and module sharing.
import { previewEntries } from './previewEntries.generated.js';

let manifest;
const styles = new Map();

function hasUsableSheet(href) {
  return [...document.styleSheets].some(sheet => {
    if (sheet.href !== href || sheet.disabled) return false;
    // Chromium may expose a sheet after the request failed. Only reuse parsed local CSS.
    try {
      return sheet.cssRules.length > 0;
    } catch {
      return false;
    }
  });
}

function loadStylesheet(href, attempt) {
  if (styles.has(href)) return styles.get(href);
  if (hasUsableSheet(href)) return;
  const pending = new Promise((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    const url = new URL(href);
    url.searchParams.set('wb-retry', String(attempt));
    link.href = url.href;
    link.onload = resolve;
    link.onerror = () => {
      link.remove();
      reject(Error('预览样式加载失败'));
    };
    document.head.append(link);
  }).catch(error => {
    styles.delete(href);
    throw error;
  });
  styles.set(href, pending);
  return pending;
}

function localAsset(base, file) {
  if (typeof file !== 'string' || !/^assets\/[\w./-]+$/.test(file) || file.split('/').includes('..')) {
    throw Error('无效的本地预览文件');
  }
  return new URL(file, base);
}

export async function recoverPreview(id, attempt) {
  const base = new URL(import.meta.env.BASE_URL, document.baseURI);
  let url;
  if (import.meta.env.DEV) {
    if (!Object.hasOwn(previewEntries, id)) throw Error('未知的预览条目');
    url = new URL(previewEntries[id], base);
  } else {
    manifest ??= fetch(new URL('workbench-previews.json', base), { cache: 'no-cache' })
      .then(response => {
        if (!response.ok) throw Error('预览清单加载失败');
        return response.json();
      })
      .catch(error => {
        manifest = undefined;
        throw error;
      });
    const entry = (await manifest)[id];
    if (!entry) throw Error('预览条目不在本次构建中');
    await Promise.all(entry.css.map(file => loadStylesheet(localAsset(base, file).href, attempt)));
    url = localAsset(base, entry.file);
  }
  url.searchParams.set('wb-retry', String(attempt));
  return import(/* @vite-ignore */ url.href);
}
