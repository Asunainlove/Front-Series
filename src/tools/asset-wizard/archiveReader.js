import { MAX_DOCUMENT_JSON_BYTES } from './documentCodec.js';
import { PACKAGE_LIMIT, PACKAGE_PATHS } from './archiveFormat.js';
import { restore } from './model.js';



const crcTable = Uint32Array.from({ length: 256 }, (_, v) => {
  for (let i = 0; i < 8; i++) v = v & 1 ? 0xedb88320 ^ (v >>> 1) : v >>> 1;
  return v >>> 0;
});
function crc(bytes) {
  let n = 0xffffffff;
  for (const v of bytes) n = crcTable[(n ^ v) & 255] ^ (n >>> 8);
  return (n ^ 0xffffffff) >>> 0;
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
    if (!PACKAGE_PATHS.has(name) || names.has(name) || size > PACKAGE_LIMIT || (total += size) > PACKAGE_LIMIT)
      invalid();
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
