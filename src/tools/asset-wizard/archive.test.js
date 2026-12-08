import test from 'node:test';
import assert from 'node:assert/strict';
import { zipSync, strToU8 } from 'fflate';
import { initial, MAX_LIBRARY_ASSETS, restore } from './model.js';
import { exportPackage } from './archive.js';
import { PACKAGE_LIMIT } from './archiveFormat.js';
import { readPackage, readPackageDocument } from './archiveReader.js';
import { manifest } from './projectManifest.js';
import { MAX_DOCUMENT_JSON_BYTES } from './documentCodec.js';

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function u16(n) {
  return [n & 255, (n >>> 8) & 255];
}
function u32(n) {
  return [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
}
function duplicateZip(entries) {
  const local = [],
    central = [];
  let offset = 0;
  for (const [name, content] of entries) {
    const n = strToU8(name),
      data = typeof content === 'string' ? strToU8(content) : content,
      crc = crc32(data);
    const lh = Uint8Array.from([
      ...u32(0x04034b50),
      ...u16(20),
      ...u16(0),
      ...u16(0),
      ...u16(0),
      ...u16(0),
      ...u32(crc),
      ...u32(data.length),
      ...u32(data.length),
      ...u16(n.length),
      ...u16(0),
      ...n,
      ...data
    ]);
    const ch = Uint8Array.from([
      ...u32(0x02014b50),
      ...u16(0x0314),
      ...u16(20),
      ...u16(0),
      ...u16(0),
      ...u16(0),
      ...u16(0),
      ...u32(crc),
      ...u32(data.length),
      ...u32(data.length),
      ...u16(n.length),
      ...u16(0),
      ...u16(0),
      ...u16(0),
      ...u16(0),
      ...u32(0x80000000),
      ...u32(offset),
      ...n
    ]);
    local.push(lh);
    central.push(ch);
    offset += lh.length;
  }
  const cd = central.reduce((n, item) => n + item.length, 0),
    count = central.length;
  const end = Uint8Array.from([
    ...u32(0x06054b50),
    ...u16(0),
    ...u16(0),
    ...u16(count),
    ...u16(count),
    ...u32(cd),
    ...u32(offset),
    ...u16(0)
  ]);
  const all = [...local, ...central, end],
    length = all.reduce((n, item) => n + item.length, 0),
    out = new Uint8Array(length);
  let pos = 0;
  for (const item of all) {
    out.set(item, pos);
    pos += item.length;
  }
  return out;
}

const state = initial();
const journal = [];
const document = manifest(state, journal);

test('完整素材 ZIP 往返只恢复项目 journal', async () => {
  const bytes = exportPackage(state, journal);
  const imported = await readPackage(bytes);
  assert.deepEqual(imported.state, restore(document).state);
});

test('拒绝路径穿越、重复路径和越界文件体积', async () => {
  await assert.rejects(
    readPackageDocument(
      zipSync({ 'project.json': strToU8(document), '../escape.js': strToU8('alert(1)') }, { level: 0 })
    )
  );
  await assert.rejects(
    readPackageDocument(
      duplicateZip([
        ['project.json', document],
        ['project.json', document]
      ])
    )
  );
  const huge = new Uint8Array(PACKAGE_LIMIT + 1);
  await assert.rejects(
    readPackageDocument(zipSync({ 'project.json': strToU8(document), 'app/src/main.jsx': huge }, { level: 0 }))
  );
});

test('reads DEFLATE-compressed packages and checks ignored payload checksums', async () => {
  const archive = zipSync(
    {
      'project.json': strToU8(document),
      'app/src/main.jsx': strToU8('export default ' + JSON.stringify('source text '.repeat(500)))
    },
    { level: 6 }
  );
  const parsed = await readPackageDocument(archive);
  assert.deepEqual(parsed, JSON.parse(document));

  const marker = strToU8('app/src/main.jsx');
  let nameOffset = -1;
  for (let i = 30; i + marker.length <= archive.length; i++) {
    if (
      archive[i - 30] !== 0x50 ||
      archive[i - 29] !== 0x4b ||
      archive[i - 28] !== 0x03 ||
      archive[i - 27] !== 0x04 ||
      !marker.every((byte, index) => archive[i + index] === byte)
    )
      continue;
    nameOffset = i;
    break;
  }
  assert.notEqual(nameOffset, -1);
  const localOffset = nameOffset - 30;
  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  assert.equal(view.getUint16(localOffset + 8, true), 8);
  assert.equal(view.getUint16(localOffset + 26, true), marker.length);
  assert.equal(view.getUint16(localOffset + 28, true), 0);

  const damaged = archive.slice();
  damaged[nameOffset + marker.length] ^= 1;
  await assert.rejects(readPackageDocument(damaged));
});

test('ZIP import rejects DEFLATE output larger than its declared uncompressed size', async () => {
  const path = 'app/src/main.jsx';
  const archive = zipSync({ 'project.json': strToU8(document), [path]: strToU8('x'.repeat(1_000_000)) }, { level: 9 });
  const marker = strToU8(path);
  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  let localOffset = -1;
  let centralOffset = -1;

  for (let offset = 0; offset + 46 + marker.length <= archive.length; offset++) {
    if (
      localOffset === -1 &&
      view.getUint32(offset, true) === 0x04034b50 &&
      view.getUint16(offset + 26, true) === marker.length &&
      marker.every((byte, index) => archive[offset + 30 + index] === byte)
    )
      localOffset = offset;
    if (
      centralOffset === -1 &&
      view.getUint32(offset, true) === 0x02014b50 &&
      view.getUint16(offset + 28, true) === marker.length &&
      marker.every((byte, index) => archive[offset + 46 + index] === byte)
    )
      centralOffset = offset;
    if (localOffset !== -1 && centralOffset !== -1) break;
  }

  assert.notEqual(localOffset, -1);
  assert.notEqual(centralOffset, -1);
  assert.equal(view.getUint32(localOffset + 22, true), 1_000_000);
  assert.equal(view.getUint32(centralOffset + 24, true), 1_000_000);

  view.setUint32(localOffset + 22, 1, true);
  view.setUint32(centralOffset + 24, 1, true);
  await assert.rejects(readPackageDocument(archive), /ZIP 格式无效/);
});

test('ZIP import rejects a journal-only document that exceeds the combined asset limit', async () => {
  const journal = [
    { type: 'start', name: '容量边界', projectType: '作品集' },
    ...Array.from({ length: MAX_LIBRARY_ASSETS + 1 }, (_, index) => ({
      type: 'saveAsset',
      id: `id-archive-${index}`,
      sourceId: 'local/heading',
      name: `标题 ${index}`,
      value: '内容'
    }))
  ];
  const bytes = zipSync({ 'project.json': strToU8(JSON.stringify({ schemaVersion: 2, journal })) }, { level: 0 });

  await assert.rejects(readPackage(bytes), /素材库超过 12,000 项导入上限/);
});

test('ZIP enforces the project JSON byte limit before parsing, including whitespace', async () => {
  const oversized = document.padEnd(MAX_DOCUMENT_JSON_BYTES + 1, ' ');
  const archive = zipSync({ 'project.json': strToU8(oversized) }, { level: 1 });
  await assert.rejects(readPackageDocument(archive), /项目 JSON 超过安全上限/);
});

test('损坏 project CRC 被拒绝；允许路径中的导入脚本从不执行', async () => {
  const bytes = exportPackage(state, journal),
    copy = bytes.slice();
  const marker = strToU8('project.json');
  let offset = -1;
  for (let i = 0; i < copy.length - marker.length; i++) {
    let ok = true;
    for (let j = 0; j < marker.length; j++)
      if (copy[i + j] !== marker[j]) {
        ok = false;
        break;
      }
    if (ok && i >= 30 && copy[i - 30] === 0x50 && copy[i - 29] === 0x4b) {
      offset = i + marker.length;
      break;
    }
  }
  assert.notEqual(offset, -1);
  copy[offset + 2] ^= 0x20;
  await assert.rejects(readPackageDocument(copy));
  const code = 'globalThis.__WORKBENCH_ARCHIVE_EXECUTED__=true';
  const raw = zipSync({ 'project.json': strToU8(document), 'app/src/main.jsx': strToU8(code) }, { level: 0 });
  delete globalThis.__WORKBENCH_ARCHIVE_EXECUTED__;
  const parsed = await readPackageDocument(raw);
  assert.equal(parsed.schemaVersion, 2);
  assert.equal(globalThis.__WORKBENCH_ARCHIVE_EXECUTED__, undefined);
});

test('oversized editable history stays replayable in exported JSON and ZIP backups', async () => {
  const journal = [
    { type: 'start', name: '容量备份', projectType: '作品集' },
    { type: 'saveAsset', id: 'id-title', name: '标题', sourceId: 'local/heading', value: '初稿' }
  ];
  for (let index = 0; index < 12_001; index++) {
    journal.push({
      type: 'editAsset',
      id: 'id-title',
      name: `标题 ${index} ${'x'.repeat(380)}`,
      props: { text: `编辑 ${index}` },
      value: `编辑 ${index}`
    });
  }
  const { state: projectState } = restore(JSON.stringify({ schemaVersion: 2, journal }));
  const exported = manifest(projectState, journal);
  const packaged = await readPackageDocument(exportPackage(projectState, journal));
  const fromZip = await readPackage(exportPackage(projectState, journal));

  assert.ok(exported.length < 4_000_000);
  assert.ok(PACKAGE_LIMIT > exported.length);
  assert.equal(JSON.parse(exported).journalArchive.entryCount, journal.length);
  assert.equal(packaged.journalArchive.entryCount, journal.length);
  assert.deepEqual(fromZip.journal, journal);
  assert.equal(fromZip.state.componentAssets[0].props.text, '编辑 12000');
});
