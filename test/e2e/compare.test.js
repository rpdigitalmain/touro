import assert from 'node:assert/strict';
import { link, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import sharp from 'sharp';
import { createTemporaryDirectory } from '../shared/temporary-directory.js';
import { createCliRunner } from './cli-runner.js';

const { exe, launch, runIn } = createCliRunner();

describe('compare', () => {
  const makeImage = () => sharp({
    create: { width: 64, height: 64, channels: 4, background: { r: 255, g: 128, b: 0, alpha: 0.5 } },
  }).png().toBuffer();

  it('writes default WebP variants for PNG next to the source and reports their sizes', async (t) => {
    const root = await createTemporaryDirectory(t, 'touro-compare-');
    const assets = join(root, 'assets');
    const destination = join(assets, '.touro-compare');
    await mkdir(assets);
    const image = await makeImage();
    const source = join(assets, 'photo.png');
    await writeFile(source, image);

    const result = runIn(root, 'compare', 'assets/photo.png');
    assert.equal(result.code, 0, result.stderr);
    assert.deepEqual(await readdir(destination), [40, 50, 60, 70, 80, 90].map((quality) => `photo-q${quality}.webp`));
    for (const quality of [40, 50, 60, 70, 80, 90]) {
      const name = `photo-q${quality}.webp`;
      const { format, size } = await sharp(await readFile(join(destination, name))).metadata();
      assert.equal(format, 'webp');
      assert.ok(size > 0);
      assert.match(result.stdout, new RegExp(`^\\s*${quality} +\\d+ B +-?\\d+\\.\\d% +photo-q${quality}\\.webp$`, 'm'));
    }
    assert.match(result.stdout, /Original size +\d+ B/);
    assert.match(result.stdout, /6 generated, 0 failed/);
    assert.deepEqual(await readFile(source), image);
    const scan = runIn(root, 'scan');
    assert.equal(scan.code, 0, scan.stderr);
    assert.doesNotMatch(scan.stdout, /touro-compare/);
  });

  it('applies custom JPEG qualities and project encoding settings in a custom output directory', async (t) => {
    const root = await createTemporaryDirectory(t, 'touro-compare-');
    const source = join(root, 'photo.png');
    const image = await sharp({
      create: { width: 64, height: 64, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    }).png().toBuffer();
    await writeFile(source, image);
    await writeFile(join(root, 'touro.config.js'), 'module.exports = { encoding: { jpeg: { background: "#00ff00" } } };');

    const result = runIn(root, 'compare', 'photo.png', '--format', 'jpeg', '--qualities', '100,1', '--output-dir', 'out/nested');
    assert.equal(result.code, 0, result.stderr);
    const destination = join(root, 'out', 'nested');
    assert.deepEqual(await readdir(destination), ['photo-q1.jpg', 'photo-q100.jpg']);
    const low = await readFile(join(destination, 'photo-q1.jpg'));
    const high = await readFile(join(destination, 'photo-q100.jpg'));
    assert.notDeepEqual(low, high);
    assert.equal((await sharp(low).metadata()).format, 'jpeg');
    const [red, green, blue] = await sharp(high).raw().toBuffer();
    assert.ok(red < 5 && green > 250 && blue < 5);
    assert.ok(result.stdout.indexOf('photo-q100.jpg') < result.stdout.indexOf('photo-q1.jpg'));
    assert.deepEqual(await readFile(source), image);
  });

  it('resolves compare defaults from the project file and overrides them independently', async (t) => {
    const root = await createTemporaryDirectory(t, 'touro-compare-');
    await mkdir(join(root, 'assets'));
    await writeFile(join(root, 'assets', 'photo.png'), await makeImage());
    await writeFile(join(root, 'touro.config.js'), `module.exports = {
      compare: { qualities: [50, 70, 90], outputDirectory: './comparisons' },
      optimize: { quality: 15, format: 'jpeg' },
    };`);

    const source = 'assets/photo.png';
    const configured = runIn(root, 'compare', source);
    assert.equal(configured.code, 0, configured.stderr);
    const destination = join(root, 'comparisons');
    assert.deepEqual(await readdir(destination), ['photo-q50.webp', 'photo-q70.webp', 'photo-q90.webp']);

    const qualities = runIn(root, 'compare', source, '--qualities', '40');
    assert.equal(qualities.code, 0, qualities.stderr);
    assert.deepEqual(await readdir(destination), ['photo-q40.webp', 'photo-q50.webp', 'photo-q70.webp', 'photo-q90.webp']);

    const output = runIn(root, 'compare', source, '--output-dir', '.touro-compare', '--format', 'jpeg');
    assert.equal(output.code, 0, output.stderr);
    assert.deepEqual(await readdir(join(root, '.touro-compare')), ['photo-q50.jpg', 'photo-q70.jpg', 'photo-q90.jpg']);
  });

  it('keeps the default output beside a nested source with a generated configuration', async (t) => {
    const root = await createTemporaryDirectory(t, 'touro-compare-');
    const assets = join(root, 'assets');
    await mkdir(assets);
    await writeFile(join(assets, 'photo.png'), await makeImage());
    const init = runIn(root, 'init');
    assert.equal(init.code, 0, init.stderr);

    const result = runIn(root, 'compare', 'assets/photo.png', '--qualities', '60');
    assert.equal(result.code, 0, result.stderr);
    const skipped = runIn(root, 'compare', 'assets/photo.png', '--no-config', '--qualities', '80');
    assert.equal(skipped.code, 0, skipped.stderr);
    assert.deepEqual(await readdir(join(assets, '.touro-compare')), ['photo-q60.webp', 'photo-q80.webp']);
  });

  it('keeps JPEG and WebP output formats by default for those input formats', async (t) => {
    const root = await createTemporaryDirectory(t, 'touro-compare-');
    for (const [format, extension] of [['jpeg', 'jpg'], ['webp', 'webp']]) {
      const image = await sharp(await makeImage()).toFormat(format).toBuffer();
      const source = join(root, `photo.${extension}`);
      await writeFile(source, image);
      const result = runIn(root, 'compare', source, '--qualities', '50');
      assert.equal(result.code, 0, result.stderr);
      const variant = await readFile(join(root, '.touro-compare', `photo-q50.${extension}`));
      assert.equal((await sharp(variant).metadata()).format, format);
      assert.deepEqual(await readFile(source), image);
    }
  });

  it('rejects invalid usage and invalid inputs before creating variants', async (t) => {
    const root = await createTemporaryDirectory(t, 'touro-compare-');
    await writeFile(join(root, 'invalid.png'), 'not an image');
    await writeFile(join(root, 'unsupported.gif'), 'not a supported image');
    await mkdir(join(root, 'directory.png'));

    for (const args of [
      [], ['invalid.png', 'other.png'], ['invalid.png', '--format', 'png'],
      ['invalid.png', '--qualities', '80,80'], ['invalid.png', '--qualities', '101'],
      ['invalid.png', '--output-dir', ' '],
    ]) {
      assert.equal(runIn(root, 'compare', ...args).code, 2, args.join(' '));
    }
    for (const [path, message] of [
      ['missing.png', /does not exist/], ['invalid.png', /image is damaged/],
      ['directory.png', /regular image file/], ['unsupported.gif', /choose a JPEG, PNG, or WebP image/],
    ]) {
      const result = runIn(root, 'compare', path);
      assert.equal(result.code, 1);
      assert.match(result.stderr, message);
      assert.equal(result.stdout, '');
    }
    assert.deepEqual(await readdir(root), ['directory.png', 'invalid.png', 'unsupported.gif']);
  }, 10_000);

  it('preserves existing variants and fails before writing other variants on a name conflict', async (t) => {
    const root = await createTemporaryDirectory(t, 'touro-compare-');
    const image = await makeImage();
    await writeFile(join(root, 'photo.png'), image);
    const destination = join(root, 'out');
    await mkdir(destination);
    await writeFile(join(destination, 'photo-q80.webp'), 'existing variant');
    await writeFile(join(destination, 'photo-q90.webp'), 'another existing variant');

    const result = runIn(root, 'compare', 'photo.png', '--qualities', '40,80,90', '--output-dir', 'out');
    assert.equal(result.code, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /^error: Comparison files already exist\./);
    assert.match(result.stderr, /photo-q80\.webp/);
    assert.match(result.stderr, /photo-q90\.webp/);
    assert.match(result.stderr, /Use --force to overwrite existing files or --output-dir to choose another destination/);
    assert.deepEqual(await readdir(destination), ['photo-q80.webp', 'photo-q90.webp']);
    assert.equal(await readFile(join(destination, 'photo-q80.webp'), 'utf8'), 'existing variant');
    assert.deepEqual(await readFile(join(root, 'photo.png')), image);
  });

  it('replaces only the requested files with --force', async (t) => {
    const root = await createTemporaryDirectory(t, 'touro-compare-');
    const source = join(root, 'photo.png');
    const image = await makeImage();
    await writeFile(source, image);
    const destination = join(root, 'out');
    await mkdir(destination);
    for (const name of ['photo-q40.webp', 'photo-q90.webp', 'photo-q40.jpg', 'notes.txt']) {
      await writeFile(join(destination, name), name);
    }

    const help = runIn(root, 'compare', '--help');
    assert.match(help.stdout, /--force/);
    const result = runIn(root, 'compare', source, '--format', 'webp', '--qualities', '40,80', '--output-dir', 'out', '--force');
    assert.equal(result.code, 0, result.stderr);
    assert.match(result.stderr, /Matching comparison files will be replaced/);
    assert.match(result.stdout, /2 generated, 0 failed/);
    for (const name of ['photo-q40.webp', 'photo-q80.webp']) {
      const variant = await readFile(join(destination, name));
      assert.equal((await sharp(variant).metadata()).format, 'webp');
    }
    for (const name of ['photo-q90.webp', 'photo-q40.jpg', 'notes.txt']) {
      assert.equal(await readFile(join(destination, name), 'utf8'), name);
    }
    assert.deepEqual(await readFile(source), image);
  });

  it('rejects directories and aliases of the original as forced targets', async (t) => {
    const root = await createTemporaryDirectory(t, 'touro-compare-');
    const source = join(root, 'photo.png');
    const image = await makeImage();
    await writeFile(source, image);
    const directory = join(root, 'photo-q80.webp');
    await mkdir(directory);
    await writeFile(join(directory, 'keep.txt'), 'keep');
    const alias = join(root, 'photo-q90.webp');
    await link(source, alias);

    for (const quality of [80, 90]) {
      const result = runIn(root, 'compare', source, '--qualities', `40,${quality}`, '--output-dir', '.', '--force');
      assert.equal(result.code, 1);
      assert.match(result.stderr, /must be a regular file distinct from the source/);
      assert.equal(result.stdout, '');
    }
    assert.equal(await readFile(join(directory, 'keep.txt'), 'utf8'), 'keep');
    assert.deepEqual(await readFile(alias), image);
    assert.deepEqual(await readFile(source), image);
    assert.deepEqual(await readdir(root), ['photo-q80.webp', 'photo-q90.webp', 'photo.png']);
  });

  it.skipIf(Boolean(exe))('reports denied filesystem writes and preserves the original', async (t) => {
    const root = await createTemporaryDirectory(t, 'touro-compare-');
    const image = await makeImage();
    await writeFile(join(root, 'photo.png'), image);
    const existing = join(root, 'photo-q40.webp');
    await writeFile(existing, 'existing variant');
    const result = launch(root, ['compare', 'photo.png', '--qualities', '40', '--output-dir', '.', '--force'], [
      '--permission', '--allow-fs-read=*', '--allow-addons',
    ]);
    assert.equal(result.code, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /permission denied/);
    assert.equal(await readFile(existing, 'utf8'), 'existing variant');
    assert.deepEqual(await readFile(join(root, 'photo.png')), image);
  });
});
