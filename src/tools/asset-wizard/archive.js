import { zipSync, strToU8 } from 'fflate';
import { brief } from './delivery.js';
import { manifest } from './projectManifest.js';
import { appFiles, EXPORTED_NODE_MIN } from './exportApp.js';
import { restore } from './model.js';
import { MAX_DOCUMENT_JSON_BYTES } from './documentCodec.js';
import { license, licenseUrl } from './sources.js';
const json = value => JSON.stringify(value, null, 2);
export const PACKAGE_LIMIT = 16 * 1024 * 1024;
const ENTRY_LIMIT = PACKAGE_LIMIT;
export const PACKAGE_PATHS = new Set([
  'project.json',
  'component-library/manifest.json',
  'animation-library/manifest.json',
  'layout-library/layout.json',
  'assembly/assembly.json',
  'assembly/adapters.json',
  'AI-BRIEF.md',
  'prompts/implement.md',
  'ASSETS.md',
  'LICENSES.md',
  'README.md',
  'app/package.json',
  'app/install-assets.mjs',
  'app/vite.config.js',
  'app/index.html',
  'app/src/adapters.js',
  'app/src/main.jsx',
  'app/src/site.json',
  'app/src/styles.css'
]);
export function packageFiles(state, journal) {
  const app = appFiles(state);
  const assets = [...state.componentAssets, ...state.animationAssets];
  return {
    ...app,
    'project.json': manifest(state, journal),
    'component-library/manifest.json': json(state.componentAssets),
    'animation-library/manifest.json': json(state.animationAssets),
    'layout-library/layout.json': json({ pages: state.pages, layouts: state.layouts }),
    'assembly/assembly.json': json(state.bindings),
    'assembly/adapters.json': json(
      assets.map(a => ({
        assetId: a.assetId,
        sourceId: a.sourceId,
        sourceVariant: a.sourceVariant,
        previewStatus: a.previewStatus
      }))
    ),
    'AI-BRIEF.md': brief(state),
    'prompts/implement.md':
      '按 layout-library 的三个断点布置页面。用 assembly 中每个槽位最新保存的可预览方案找到组件和有序动效。复用 app 中的渲染入口。为表单接入业务接口时保留可访问名称和减少动效设置。',
    'ASSETS.md': [
      '# 安装清单',
      ...assets.map(a =>
        [a.name, a.registryId || a.sourceId, a.pinnedUrl || '工作台基础组件', ...(a.dependencies || [])].join(' · ')
      )
    ].join('\n\n'),
    'LICENSES.md': [
      '# 许可与来源',
      '公开组件来自 David Haz / React Bits。上游版权与使用条件随所选组件保留。',
      license,
      licenseUrl,
      '本素材包分发链接、布局、参数和装配代码。目标项目从官方 registry 安装上游组件。'
    ].join('\n\n'),
    'README.md':
      '# ' +
      state.project.name +
      `\n\n在 app 目录使用 Node.js ${EXPORTED_NODE_MIN} 或以上版本运行以下命令。首次安装依赖和选用的公开组件需要网络。` +
      '\n\n```sh\nnpm install\nnpm run assets\nnpm run dev\n```\n\n用 npm run build 生成静态站点。有对应版本的本地 registry 时，可执行 npm run assets -- /path/to/public/r。组件库包含所有保存项；装配应用按每个槽位最后保存的方案使用对应的分发版本。\n\n把 ZIP 或 project.json 导回工作台可继续编辑。'
  };
}
const crcTable = Uint32Array.from({ length: 256 }, (_, v) => {
  for (let i = 0; i < 8; i++) v = v & 1 ? 0xedb88320 ^ (v >>> 1) : v >>> 1;
  return v >>> 0;
});
function crc(bytes) {
  let n = 0xffffffff;
  for (const v of bytes) n = crcTable[(n ^ v) & 255] ^ (n >>> 8);
  return (n ^ 0xffffffff) >>> 0;
}
export function exportPackage(state, journal) {
  const files = Object.entries(packageFiles(state, journal)).map(([name, content]) => [name, strToU8(content)]);
  if (
    files.some(([, v]) => v.length > ENTRY_LIMIT) ||
    files.reduce((n, [, v]) => n + v.length, 0) > PACKAGE_LIMIT - 16384
  )
    throw Error('素材包过大，请拆分项目');
  return zipSync(Object.fromEntries(files), { level: 0 });
}
const invalid = () => {
  throw Error('素材包目录、路径、大小或 ZIP 格式无效');
};
export async function readPackageDocument(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 22 || bytes.length > PACKAGE_LIMIT) invalid();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    u16 = i => view.getUint16(i, true),
    u32 = i => view.getUint32(i, true);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  // The package format is a single-disk ZIP32 archive with regular files and no data descriptors, links or extra fields.
  const end = bytes.length - 22,
    start = u32(end + 16),
    count = u16(end + 10);
  if (
    u32(end) !== 0x06054b50 ||
    u16(end + 20) ||
    u32(end + 4) ||
    count !== u16(end + 8) ||
    !count ||
    count > PACKAGE_PATHS.size ||
    start + u32(end + 12) !== end
  )
    invalid();
  let pos = start,
    total = 0,
    project = null;
  const entries = [];
  const names = new Set(),
    spans = [];
  for (let i = 0; i < count; i++) {
    if (pos + 46 > end || u32(pos) !== 0x02014b50) invalid();
    const flags = u16(pos + 8),
      method = u16(pos + 10),
      size = u32(pos + 24),
      packed = u32(pos + 20),
      hash = u32(pos + 16),
      attr = u32(pos + 38),
      offset = u32(pos + 42),
      length = u16(pos + 28);
    const next = pos + 46 + length;
    if (
      next > end ||
      flags & ~0x800 ||
      ![0, 8].includes(method) ||
      u16(pos + 30) ||
      u16(pos + 32) ||
      u16(pos + 34) ||
      attr & 0x410 ||
      ![0, 0x8000].includes((attr >>> 16) & 0xf000)
    )
      invalid();
    const name = decoder.decode(bytes.subarray(pos + 46, next));
    if (!PACKAGE_PATHS.has(name) || names.has(name) || size > ENTRY_LIMIT || (total += size) > PACKAGE_LIMIT) invalid();
    if (name === 'project.json' && size > MAX_DOCUMENT_JSON_BYTES) throw Error('项目 JSON 超过安全上限。');
    names.add(name);
    if (
      offset + 30 + length > start ||
      u32(offset) !== 0x04034b50 ||
      u16(offset + 6) !== flags ||
      u16(offset + 8) !== method ||
      u32(offset + 14) !== hash ||
      u32(offset + 18) !== packed ||
      u32(offset + 22) !== size ||
      u16(offset + 26) !== length ||
      u16(offset + 28) !== 0 ||
      decoder.decode(bytes.subarray(offset + 30, offset + 30 + length)) !== name
    )
      invalid();
    const data = offset + 30 + length;
    if (data + packed > start || (!method && packed !== size)) invalid();
    spans.push([offset, data + packed]);
    const entry = { name, method, size, hash, data: bytes.subarray(data, data + packed) };
    entries.push(entry);
    if (name === 'project.json') project = entry;
    pos = next;
  }
  if (!project || pos !== end) invalid();
  spans.sort((a, b) => a[0] - b[0]);
  let cursor = 0;
  for (const [a, b] of spans) {
    if (a !== cursor) invalid();
    cursor = b;
  }
  if (cursor !== start) invalid();
  // Check every payload without extracting anything. Only project.json is decoded/interpreted.
  let document;
  for (const entry of entries) {
    let raw = entry.data;
    if (entry.method === 8) {
      const reader = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      raw = new Uint8Array(entry.size);
      let n = 0;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (n + value.length > raw.length) invalid();
          raw.set(value, n);
          n += value.length;
        }
        if (n !== raw.length) invalid();
      } finally {
        await reader.cancel().catch(() => {});
      }
    }
    if (crc(raw) !== entry.hash) invalid();
    if (entry === project) document = JSON.parse(decoder.decode(raw));
  }
  return document;
}

export async function readPackage(bytes) {
  return restore(JSON.stringify(await readPackageDocument(bytes)), { enforceLibraryLimit: true });
}
