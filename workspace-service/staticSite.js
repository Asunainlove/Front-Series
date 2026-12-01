import { constants } from 'node:fs';
import { lstat, open, readdir, realpath } from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const packageRoot = fileURLToPath(new URL('../', import.meta.url));
export const defaultDistDir = path.resolve(packageRoot, 'dist-workspace');
const privateDirectories = new Set([
  'src',
  'scripts',
  'node_modules',
  'workspace-service',
  'local-git-service',
  'worker',
  'projects'
]);
const reservedName = /^(?:aux|con|conin\$|conout\$|nul|prn|(?:com|lpt)[0-9¹²³])(?:\.|$)/i;
const privateFile =
  /^(?:package(?:-lock)?\.json|npm-shrinkwrap\.json|(?:tsconfig|jsconfig)(?:\.[^.]+)?\.json|.+\.config\.[cm]?js)$/i;
const mime = new Map(
  Object.entries({
    html: 'text/html; charset=utf-8',
    js: 'text/javascript; charset=utf-8',
    mjs: 'text/javascript; charset=utf-8',
    css: 'text/css; charset=utf-8',
    json: 'application/json; charset=utf-8',
    webmanifest: 'application/manifest+json',
    txt: 'text/plain; charset=utf-8',
    xml: 'application/xml',
    svg: 'image/svg+xml',
    ico: 'image/x-icon',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    avif: 'image/avif',
    gif: 'image/gif',
    woff2: 'font/woff2',
    woff: 'font/woff',
    ttf: 'font/ttf',
    otf: 'font/otf',
    mp4: 'video/mp4',
    webm: 'video/webm',
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    ogg: 'audio/ogg',
    glb: 'model/gltf-binary',
    gltf: 'model/gltf+json',
    wasm: 'application/wasm'
  })
);

function inside(root, target) {
  const relative = path.relative(root, target);
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

// Work from the origin-form request target before URL normalisation can remove dot segments.
export function requestPath(target) {
  const raw = target.split('?', 1)[0];
  if (!raw.startsWith('/') || raw.includes('//')) return null;
  const segments = raw.slice(1).split('/');
  try {
    for (let i = 0; i < segments.length; i++) {
      const segment = decodeURIComponent(segments[i]);
      if (
        segment.startsWith('.') ||
        /[. ]$/.test(segment) ||
        reservedName.test(segment) ||
        /[\\/:%~<>"|?*#]/.test(segment) ||
        Array.from(segment).some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)
      )
        return null;
      segments[i] = segment;
    }
    return '/' + segments.join('/');
  } catch {
    return null;
  }
}

function missing() {
  return Object.assign(new Error('文件不可用。'), { code: 'ENOENT' });
}

async function openPublicFile(root, relative) {
  const filename = path.join(root, relative);
  if (!inside(root, filename)) throw missing();
  // Check each directory before looking up its child, including junctions in a running deployment.
  let directory = root;
  for (const segment of ['', ...relative.split('/').slice(0, -1)]) {
    directory = path.join(directory, segment);
    if (!(await lstat(directory)).isDirectory()) throw missing();
  }
  const expected = await lstat(filename, { bigint: true });
  if (!expected.isFile() || expected.nlink !== 1n) throw missing();
  // realpath checks parent junctions too. On Windows O_NOFOLLOW is unavailable.
  if (path.relative(filename, await realpath(filename)) !== '') throw missing();
  const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
  const file = await open(filename, flags);
  try {
    const stat = await file.stat({ bigint: true });
    if (
      !stat.isFile() ||
      stat.nlink !== 1n ||
      stat.dev !== expected.dev ||
      stat.ino !== expected.ino ||
      path.relative(filename, await realpath(filename)) !== ''
    )
      throw missing();
    return { file, size: Number(stat.size) };
  } catch (error) {
    await file.close();
    throw error;
  }
}

export async function checkBuildDirectory(directory = defaultDistDir) {
  const root = path.resolve(directory);
  const sourceRoots = [...privateDirectories, '.git', '.github'].map(name => path.join(packageRoot, name));
  sourceRoots.push(path.resolve(packageRoot, '..', 'projects'));
  if (inside(root, packageRoot) || sourceRoots.some(source => inside(source, root)) || path.dirname(root) === root) {
    throw new Error('WORKSPACE_DIST_DIR 必须指向独立的静态构建目录。');
  }
  try {
    if (path.relative(root, await realpath(root)) !== '') throw missing();
    const entries = new Set((await readdir(root)).map(name => name.toLowerCase()));
    if (entries.has('.git') || entries.has('node_modules') || entries.has('vite.config.js')) throw missing();
    const { file } = await openPublicFile(root, 'index.html');
    await file.close();
  } catch {
    throw new Error('找不到安全的构建入口 index.html。请运行 npm run build:workspace 或检查 WORKSPACE_DIST_DIR。');
  }
  return root;
}

// Resolve the existing prefix even when the DB and its directories have yet to be created.
// A dangling link fails closed instead of creating a new database through it.
export async function privateDatabasePath(databasePath, root) {
  if (databasePath === ':memory:') return databasePath;
  const filename = path.resolve(databasePath);
  const rejectPublic = target => {
    if (inside(root, target)) throw new Error('WORKSPACE_DB_PATH 必须位于静态构建目录之外。');
  };
  rejectPublic(filename);
  let current = filename;
  const missingParts = [];
  for (;;) {
    try {
      await lstat(current);
      break;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    missingParts.unshift(path.basename(current));
    const parent = path.dirname(current);
    if (parent === current) throw new Error('WORKSPACE_DB_PATH 无效。');
    current = parent;
  }
  const canonical = path.join(await realpath(current), ...missingParts);
  rejectPublic(canonical);
  return canonical;
}

const staticHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin'
};
export function emptyResponse(res, status, headers = {}) {
  res.writeHead(status, { ...staticHeaders, 'Cache-Control': 'no-store', 'Content-Length': 0, ...headers });
  res.end();
}

function publicFile(pathname) {
  if (pathname === '/asset-wizard' || pathname === '/asset-wizard/') return 'index.html';
  const cleanPath = pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  const parts = cleanPath.slice(1).split('/');
  if (parts.some(part => !part || privateDirectories.has(part.toLowerCase()) || privateFile.test(part))) return null;
  const relative = parts.join('/');
  const extension = path.posix.extname(relative).slice(1).toLowerCase();
  // Full documentation builds also emit real HTML files for their clean routes.
  if (!extension) return relative.endsWith('/index') ? `${relative}/index.html` : `${relative}.html`;
  if (cleanPath !== pathname) return null;
  return mime.has(extension) ? relative : null;
}

// Safari requests byte ranges when loading mobile gallery video. Ignore unsupported multi-range requests.
function byteRange(header, size) {
  const match = typeof header === 'string' && /^bytes=(\d*)-(\d*)$/i.exec(header);
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return { start, end };
}

export async function serveBuild(req, res, pathname, root) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return emptyResponse(res, 405, { Allow: 'GET, HEAD' });
  if (pathname === '/') return emptyResponse(res, 302, { Location: '/asset-wizard' + req.url.slice(1) });
  const relative = publicFile(pathname);
  if (!relative) return emptyResponse(res, 404);
  let file;
  try {
    const opened = await openPublicFile(root, relative);
    file = opened.file;
    const size = opened.size;
    const extension = path.extname(relative).slice(1).toLowerCase();
    const headers = {
      ...staticHeaders,
      'Content-Type': mime.get(extension),
      'Content-Length': size,
      'Accept-Ranges': 'bytes',
      'Cache-Control': /^assets\/[^/]+-[\w-]{8}\.(?:js|css|woff2?)$/.test(relative)
        ? 'public, max-age=31536000, immutable'
        : 'no-cache'
    };
    if (relative.toLowerCase() === 'index.html') {
      // The full docs build includes external analytics scripts. Keep the share fragment local.
      headers['Content-Security-Policy'] =
        "script-src-elem 'self' 'unsafe-inline'; base-uri 'self'; object-src 'none'; frame-ancestors 'self'";
    }
    const range = req.method === 'GET' && !req.headers['if-range'] ? byteRange(req.headers.range, size) : null;
    if (range) {
      if (range.start > range.end) return emptyResponse(res, 416, { 'Content-Range': `bytes */${size}` });
      headers['Content-Range'] = `bytes ${range.start}-${range.end}/${size}`;
      headers['Content-Length'] = range.end - range.start + 1;
    }
    res.writeHead(range ? 206 : 200, headers);
    if (req.method === 'HEAD' || size === 0) return res.end();
    await pipeline(file.createReadStream(range ?? {}), res);
  } catch {
    if (!res.headersSent && !res.destroyed) emptyResponse(res, 404);
    else res.destroy();
  } finally {
    if (file) await file.close();
  }
}
