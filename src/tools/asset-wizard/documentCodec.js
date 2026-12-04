import { Gunzip, gzipSync, strToU8 } from 'fflate';

export const JOURNAL_ARCHIVE_ENCODING = 'gzip-base64';
export const MAX_DOCUMENT_JSON_BYTES = 16_000_000;
export const MAX_EXPANDED_DOCUMENT_BYTES = 64_000_000;
export const MAX_REPLAY_ENTRIES = 50_000;
export const MAX_PLAIN_JOURNAL_ENTRIES = 12_000;
export const PACK_DOCUMENT_AT_BYTES = 3_500_000;
const GZIP_INPUT_CHUNK_BYTES = 1024;

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const lookup = new Int16Array(128).fill(-1);
for (let index = 0; index < alphabet.length; index++) lookup[alphabet.charCodeAt(index)] = index;
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit++) crc = (crc & 1 ? 0xedb88320 : 0) ^ (crc >>> 1);
  return crc >>> 0;
});

function invalidArchive() {
  return Error('项目历史压缩包无效或超过安全上限。');
}

function encodeBase64(bytes) {
  const parts = [];
  let encoded = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index];
    const hasSecond = index + 1 < bytes.length;
    const hasThird = index + 2 < bytes.length;
    const second = hasSecond ? bytes[index + 1] : 0;
    const third = hasThird ? bytes[index + 2] : 0;
    encoded +=
      alphabet[first >> 2] +
      alphabet[((first & 3) << 4) | (second >> 4)] +
      (hasSecond ? alphabet[((second & 15) << 2) | (third >> 6)] : '=') +
      (hasThird ? alphabet[third & 63] : '=');
    if (encoded.length >= 16_384) {
      parts.push(encoded);
      encoded = '';
    }
  }
  if (encoded) parts.push(encoded);
  return parts.join('');
}

function readUint32(bytes, offset) {
  return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0;
}

function crc32(bytes) {
  let crc = -1;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  return ~crc >>> 0;
}

function gunzipBounded(compressed, maxBytes) {
  const chunks = [];
  let total = 0;
  const stream = new Gunzip(chunk => {
    total += chunk.length;
    if (total > maxBytes) throw invalidArchive();
    if (chunk.length) chunks.push(chunk);
  });
  // The final gzip trailer describes the whole archive only for a single-member stream.
  stream.onmember = () => {
    throw invalidArchive();
  };
  // Small input slices limit transient output bursts before the expanded-size check runs.
  for (let offset = 0; offset < compressed.length; offset += GZIP_INPUT_CHUNK_BYTES) {
    const end = Math.min(offset + GZIP_INPUT_CHUNK_BYTES, compressed.length);
    stream.push(compressed.subarray(offset, end), end === compressed.length);
  }
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

function decodeBase64(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length % 4 !== 0) {
    throw invalidArchive();
  }
  const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0;
  const end = value.length - padding;
  const digit = index => lookup[value.charCodeAt(index)] ?? -1;
  const bytes = new Uint8Array((value.length / 4) * 3 - padding);
  let offset = 0;
  for (let index = 0; index < value.length; index += 4) {
    const a = digit(index);
    const b = digit(index + 1);
    const c = index + 2 < end ? digit(index + 2) : 0;
    const d = index + 3 < end ? digit(index + 3) : 0;
    if (a < 0 || b < 0 || c < 0 || d < 0) throw invalidArchive();
    if (offset < bytes.length) bytes[offset++] = (a << 2) | (b >> 4);
    if (offset < bytes.length) bytes[offset++] = ((b & 15) << 4) | (c >> 2);
    if (offset < bytes.length) bytes[offset++] = ((c & 3) << 6) | d;
  }
  return bytes;
}

export function utf8ByteLength(value) {
  return strToU8(value).length;
}

export function expandJournalDocument(document) {
  if (!document || typeof document !== 'object' || Array.isArray(document)) throw Error('无法识别项目格式');
  if (!Object.hasOwn(document, 'journalArchive')) return document;
  const archive = document.journalArchive;
  if (
    Object.hasOwn(document, 'journal') ||
    archive?.encoding !== JOURNAL_ARCHIVE_ENCODING ||
    !Number.isSafeInteger(archive.entryCount) ||
    archive.entryCount < 0 ||
    archive.entryCount > MAX_REPLAY_ENTRIES ||
    typeof archive.data !== 'string' ||
    archive.data.length > MAX_DOCUMENT_JSON_BYTES
  ) {
    throw invalidArchive();
  }

  try {
    const compressed = decodeBase64(archive.data);
    if (compressed.length < 18 || compressed[0] !== 0x1f || compressed[1] !== 0x8b) throw invalidArchive();
    const trailer = compressed.length - 8;
    const expectedCrc = readUint32(compressed, trailer);
    const expectedBytes = readUint32(compressed, trailer + 4);
    if (expectedBytes > MAX_EXPANDED_DOCUMENT_BYTES) throw invalidArchive();
    const expanded = gunzipBounded(compressed, MAX_EXPANDED_DOCUMENT_BYTES);
    if (expanded.length !== expectedBytes || crc32(expanded) !== expectedCrc) throw invalidArchive();
    const journal = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(expanded));
    if (!Array.isArray(journal) || journal.length !== archive.entryCount || journal.length > MAX_REPLAY_ENTRIES) {
      throw invalidArchive();
    }
    const result = { ...document, journal };
    delete result.journalArchive;
    return result;
  } catch {
    throw invalidArchive();
  }
}

const fileTooLarge = () => Error('项目文件超过安全上限，当前草稿未覆盖。');
const historyTooLarge = () => Error('项目历史超过安全上限，当前草稿未覆盖。');
const wireSize = raw => (raw.length > MAX_DOCUMENT_JSON_BYTES ? Infinity : utf8ByteLength(raw));

export function readJournalDocument(raw) {
  if (typeof raw !== 'string' || wireSize(raw) > MAX_DOCUMENT_JSON_BYTES) throw Error('项目文件过大');
  return expandJournalDocument(JSON.parse(raw));
}

function prepareJournalInput(document, { byCount = true } = {}) {
  if (!document || typeof document !== 'object' || Array.isArray(document)) throw Error('无法识别项目格式');
  const packedInput = Object.hasOwn(document, 'journalArchive');
  if (!packedInput && (!Array.isArray(document.journal) || document.journal.length > MAX_REPLAY_ENTRIES)) {
    throw historyTooLarge();
  }
  const raw = JSON.stringify(document);
  if (typeof raw !== 'string') throw fileTooLarge();
  const rawBytes = wireSize(raw);
  if (packedInput) {
    if (rawBytes > MAX_DOCUMENT_JSON_BYTES) throw fileTooLarge();
    expandJournalDocument(document);
    return { document, raw, rawBytes, journalBytes: null };
  }
  if ((!byCount || document.journal.length <= MAX_PLAIN_JOURNAL_ENTRIES) && rawBytes < PACK_DOCUMENT_AT_BYTES) {
    return { document, raw, rawBytes, journalBytes: null };
  }

  // Only the journal can shrink. Do not retain an oversized plain document as a fallback.
  if (
    rawBytes > MAX_DOCUMENT_JSON_BYTES &&
    wireSize(JSON.stringify({ ...document, journal: [] })) > MAX_DOCUMENT_JSON_BYTES
  )
    throw fileTooLarge();
  const journalJson = JSON.stringify(document.journal);
  if (journalJson.length > MAX_EXPANDED_DOCUMENT_BYTES) throw historyTooLarge();
  const journalBytes = strToU8(journalJson);
  if (journalBytes.length > MAX_EXPANDED_DOCUMENT_BYTES) throw historyTooLarge();
  return { document, raw: rawBytes <= MAX_DOCUMENT_JSON_BYTES ? raw : null, rawBytes, journalBytes };
}

function choosePackedDocument({ document, raw, rawBytes }, compressed) {
  const plain = () => {
    if (raw === null) throw fileTooLarge();
    return { document, serialized: raw };
  };
  if (4 * Math.ceil(compressed.length / 3) > MAX_DOCUMENT_JSON_BYTES) return plain();
  const packed = {
    ...document,
    journalArchive: {
      encoding: JOURNAL_ARCHIVE_ENCODING,
      entryCount: document.journal.length,
      data: encodeBase64(compressed)
    }
  };
  delete packed.journal;
  const packedJson = JSON.stringify(packed);
  const packedBytes = wireSize(packedJson);
  return packedBytes <= MAX_DOCUMENT_JSON_BYTES && packedBytes < rawBytes
    ? { document: packed, serialized: packedJson }
    : plain();
}

export function packJournalDocument(document, options) {
  return prepareJournalDocument(document, options).document;
}

export function prepareJournalDocument(document, options) {
  const input = prepareJournalInput(document, options);
  return input.journalBytes
    ? choosePackedDocument(input, gzipSync(input.journalBytes))
    : { document: input.document, serialized: input.raw };
}

async function gzipJournal(bytes) {
  if (typeof CompressionStream === 'function' && typeof Blob === 'function' && typeof Response === 'function') {
    try {
      const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
      return new Uint8Array(await new Response(stream).arrayBuffer());
    } catch {
      // Fall through to the synchronous implementation for older browsers and restricted runtimes.
    }
  }
  return gzipSync(bytes);
}

export async function prepareJournalDocumentAsync(document, options) {
  const input = prepareJournalInput(document, options);
  return input.journalBytes
    ? choosePackedDocument(input, await gzipJournal(input.journalBytes))
    : { document: input.document, serialized: input.raw };
}
