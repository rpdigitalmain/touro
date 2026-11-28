import assert from 'node:assert/strict';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { it } from 'vitest';
import { createTemporaryDirectory } from '../shared/temporary-directory.js';
import { createCliRunner } from './cli-runner.js';

const { exe, runIn } = createCliRunner();

function png() {
  return sharp({ create: { width: 120, height: 60, channels: 3, background: '#ff8000' } })
    .png({ compressionLevel: 0 }).toBuffer();
}

it('measures both simulations in memory without creating outputs, backups, or staging files', async (t) => {
  const root = await createTemporaryDirectory(t, 'touro-dry-run-');
  const path = join(root, 'sample.png');
  const original = await png();
  await writeFile(path, original);
  if (exe) assert.equal(runIn(root, 'compare', 'sample.png', '--qualities', '80', '--output-dir', 'warm').code, 0);
  const entries = await readdir(root);
  const optimize = runIn(root, 'optimize', '.', '--format', 'webp', '--dry-run', '--backup', '--verify');
  assert.equal(optimize.code, 0, optimize.stderr);
  assert.match(optimize.stdout, /measured in memory/);
  assert.match(optimize.stdout, /would create sample\.webp.*verified/);
  const compare = runIn(root, 'compare', 'sample.png', '--qualities', '80', '--dry-run', '--backup', '--verify');
  assert.equal(compare.code, 0, compare.stderr);
  assert.match(compare.stdout, /would create sample-q80\.webp.*verified/);
  assert.match(compare.stdout, /1 simulated/);
  assert.match(compare.stdout, /Would save original to .*\.touro-backup\/sample\.png/);
  assert.match(optimize.stdout, /Would remove sample\.png after publishing/);
  assert.deepEqual(await readdir(root), entries);
  assert.deepEqual(await readFile(path), original);
  const written = runIn(root, 'compare', 'sample.png', '--qualities', '80');
  assert.equal(written.code, 0, written.stderr);
  const actual = await readFile(join(root, '.touro-compare', 'sample-q80.webp'));
  assert.match(compare.stdout, new RegExp(`\\b${actual.length} B +[-\\d.]+% +would create sample-q80\\.webp`));
});

it('keeps smaller images at their original dimensions during resize and conversion', async (t) => {
  const root = await createTemporaryDirectory(t, 'touro-resize-');
  await writeFile(join(root, 'sample.png'), await png());
  const result = runIn(root, 'optimize', '.', '--format', 'jpeg', '--resize', '200x200', '--verify');
  assert.equal(result.code, 0, result.stderr);
  const { width, height, format } = await sharp(await readFile(join(root, 'sample.jpg'))).metadata();
  assert.deepEqual([width, height, format], [120, 60, 'jpeg']);
  assert.deepEqual(await readdir(root), ['sample.jpg']);
});

it('verifies WebP even when the encoder omits an opaque alpha channel', async (t) => {
  const root = await createTemporaryDirectory(t, 'touro-opaque-');
  const rgba = await sharp(await png()).ensureAlpha().png().toBuffer();
  assert.equal((await sharp(rgba).metadata()).channels, 4);
  await writeFile(join(root, 'sample.png'), rgba);
  const result = runIn(root, 'compare', 'sample.png', '--qualities', '80', '--verify');
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /verified/);
});

it('backs up nested originals before replacing them and preserves existing backups', async (t) => {
  const root = await createTemporaryDirectory(t, 'touro-backup-');
  const original = await png();
  await mkdir(join(root, 'nested'));
  const path = join(root, 'nested', 'sample.png');
  const backup = join(root, '.touro-backup', 'nested', 'sample.png');
  await writeFile(path, original);

  const first = runIn(root, 'optimize', '.', '--resize', '60x60', '--backup', '--verify');
  assert.equal(first.code, 0, first.stderr);
  assert.deepEqual(await readFile(backup), original);
  const resized = await readFile(path);
  const { width, height } = await sharp(resized).metadata();
  assert.deepEqual([width, height], [60, 30]);

  const preview = runIn(root, 'optimize', '.', '--resize', '30x30', '--backup', '--dry-run');
  assert.equal(preview.code, 1);
  assert.match(preview.stderr, /already exists/);
  const retry = runIn(root, 'optimize', '.', '--resize', '30x30', '--backup');
  assert.equal(retry.code, 1);
  assert.match(retry.stderr, /already exists/);
  assert.deepEqual(await readFile(path), resized);
  assert.deepEqual(await readFile(backup), original);
});

it('skips valid conversion targets and replaces them only with force', async (t) => {
  const root = await createTemporaryDirectory(t, 'touro-skip-');
  const original = await png();
  await writeFile(join(root, 'sample.png'), original);
  await writeFile(join(root, 'other.png'), original);
  const target = join(root, 'sample.webp');
  const old = await sharp(original).resize(10).webp().toBuffer();
  await writeFile(target, old);
  const skipped = runIn(root, 'optimize', '.', '--format', 'webp', '--skip-existing');
  assert.equal(skipped.code, 0, skipped.stderr);
  assert.match(skipped.stdout, /1 skipped/);
  assert.deepEqual(await readFile(target), old);
  assert.deepEqual(await readFile(join(root, 'sample.png')), original);
  const unrelated = await readFile(join(root, 'other.webp'));
  const forced = runIn(root, 'optimize', '.', '--format', 'webp', '--force', '--backup');
  assert.equal(forced.code, 0, forced.stderr);
  assert.notDeepEqual(await readFile(target), old);
  assert.deepEqual(await readFile(join(root, '.touro-backup', 'sample.png')), original);
  assert.deepEqual(await readFile(join(root, 'other.webp')), unrelated);
});

it('compares the remaining qualities when one existing result is invalid', async (t) => {
  const root = await createTemporaryDirectory(t, 'touro-skip-');
  const original = await png();
  await writeFile(join(root, 'sample.png'), original);
  await mkdir(join(root, 'out'));
  await writeFile(join(root, 'out', 'sample-q40.webp'), 'truncated');
  const valid = await sharp(original).webp().toBuffer();
  await writeFile(join(root, 'out', 'sample-q60.webp'), valid);
  const result = runIn(root, 'compare', 'sample.png', '--qualities', '40,60,80', '--output-dir', 'out',
    '--skip-existing', '--backup', '--verify');
  assert.equal(result.code, 1);
  assert.match(result.stdout, /1 generated, 1 failed/);
  assert.match(result.stdout, /1 skipped/);
  assert.match(result.stdout, /sample-q80\.webp.*verified/);
  assert.equal(await readFile(join(root, 'out', 'sample-q40.webp'), 'utf8'), 'truncated');
  assert.deepEqual(await readFile(join(root, 'out', 'sample-q60.webp')), valid);
  assert.deepEqual(await readFile(join(root, '.touro-backup', 'sample.png')), original);
});

it('preserves compatible EXIF, strips metadata explicitly, and keeps the oriented pixels', async (t) => {
  const root = await createTemporaryDirectory(t, 'touro-metadata-');
  const source = join(root, 'sample.jpg');
  const image = await sharp(await png()).withMetadata({ orientation: 6 })
    .withExifMerge({ IFD0: { Artist: 'Touro fixture' } }).jpeg().toBuffer();
  await writeFile(source, image);
  const keep = runIn(root, 'compare', 'sample.jpg', '--qualities', '80', '--keep-metadata', '--verify');
  assert.equal(keep.code, 0, keep.stderr);
  const strip = runIn(root, 'optimize', '.', '--strip-metadata', '--verify');
  assert.equal(strip.code, 0, strip.stderr);
  const kept = await sharp(await readFile(join(root, '.touro-compare', 'sample-q80.jpg'))).metadata();
  const stripped = await sharp(await readFile(source)).metadata();
  assert.ok(kept.exif);
  assert.ok(kept.exif.includes('Touro fixture'));
  assert.ok(kept.orientation === undefined || kept.orientation === 1);
  assert.deepEqual([kept.width, kept.height], [60, 120]);
  assert.equal(stripped.exif, undefined);
  assert.equal(stripped.icc, undefined);
  assert.deepEqual([stripped.width, stripped.height], [60, 120]);
});

it('reduces lossy quality for a size limit and preserves outputs when the limit is impossible', async (t) => {
  const root = await createTemporaryDirectory(t, 'touro-size-');
  const pixels = Buffer.alloc(96 * 96 * 3);
  let state = 123456;
  for (let i = 0; i < pixels.length; i++) {
    state = (1664525 * state + 1013904223) >>> 0;
    pixels[i] = state >>> 24;
  }
  const original = await sharp(pixels, { raw: { width: 96, height: 96, channels: 3 } }).png().toBuffer();
  await writeFile(join(root, 'sample.png'), original);
  const result = runIn(root, 'compare', 'sample.png', '--qualities', '100', '--max-size', '4KB', '--verify');
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /100 -> \d+/);
  const path = join(root, '.touro-compare', 'sample-q100.webp');
  const version = await readFile(path);
  assert.ok(version.length <= 4000);
  const impossible = runIn(root, 'compare', 'sample.png', '--qualities', '100', '--force', '--max-size', '1B');
  assert.equal(impossible.code, 1);
  assert.match(impossible.stderr, /could not meet the 1 B size limit/);
  assert.deepEqual(await readFile(path), version);
  const pngLimit = runIn(root, 'optimize', '.', '--max-size', '1B');
  assert.equal(pngLimit.code, 1);
  assert.deepEqual(await readFile(join(root, 'sample.png')), original);
}, 15_000);

it('rejects processing conflicts even when the flags straddle a subcommand', async (t) => {
  const root = await createTemporaryDirectory(t, 'touro-conflicts-');
  for (const options of [
    ['optimize', '.', '--skip-existing', '--force'],
    ['compare', 'missing.png', '--strip-metadata', '--keep-metadata'],
    ['--force', 'compare', 'missing.png', '--skip-existing'],
  ]) {
    const result = runIn(root, ...options);
    assert.equal(result.code, 2, result.stderr);
    assert.match(result.stderr, /cannot be used with/);
  }
});
