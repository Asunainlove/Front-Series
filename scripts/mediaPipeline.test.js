/* eslint-env node */
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import test from 'node:test';

function fixture() {
  const width = 16;
  const height = 12;
  const data = Buffer.alloc(width * height * 4);
  for (let offset = 0; offset < data.length; offset += 4) {
    data[offset] = 68;
    data[offset + 1] = 142;
    data[offset + 2] = 218;
    data[offset + 3] = offset % 8 === 0 ? 180 : 255;
  }
  return { data, width, height };
}

test('pinned sharp version supports thumbnail, sample, transparent and video-poster image flows', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'front-series-sharp-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const source = fixture();
  const screenshot = await sharp(source.data, {
    raw: { width: source.width, height: source.height, channels: 4 }
  }).png().toBuffer();
  const metadata = await sharp(screenshot).metadata();
  assert.deepEqual([metadata.format, metadata.width, metadata.height], ['png', source.width, source.height]);

  const sample = await sharp(screenshot).resize({ width: 8 }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([sample.info.width, sample.info.height, sample.info.channels], [8, 6, 3]);

  const thumbnail = await sharp(screenshot)
    .resize(24, 16, { fit: 'cover' })
    .webp({ quality: 80 })
    .toBuffer();
  const thumbInfo = await sharp(thumbnail).metadata();
  assert.deepEqual([thumbInfo.format, thumbInfo.width, thumbInfo.height], ['webp', 24, 16]);

  const swatchPath = path.join(directory, 'swatch.webp');
  await sharp(screenshot).resize(12, 12, { fit: 'cover' }).webp({ quality: 82, alphaQuality: 90, effort: 6 }).toFile(swatchPath);
  const swatchInfo = await sharp(await readFile(swatchPath)).metadata();
  assert.equal(swatchInfo.format, 'webp');
  assert.ok(swatchInfo.hasAlpha);

  const jpegPath = path.join(directory, 'frame.jpg');
  await sharp(source.data, { raw: { width: source.width, height: source.height, channels: 4 } })
    .removeAlpha()
    .jpeg({ quality: 95, chromaSubsampling: '4:4:4', mozjpeg: true })
    .toFile(jpegPath);
  const jpegInfo = await sharp(await readFile(jpegPath)).metadata();
  assert.deepEqual([jpegInfo.format, jpegInfo.width, jpegInfo.height], ['jpeg', source.width, source.height]);
  console.log(`Verified sharp ${sharp.versions.sharp} with libvips ${sharp.versions.vips}`);
});
