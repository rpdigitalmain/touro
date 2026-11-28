import assert from 'node:assert/strict';
import { lstat, readFile, readdir, realpath, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { it } from 'vitest';
import { replaceImage, writeImageVariant } from '../../src/images/replace.js';
import { validateImageHeader } from '../../src/images/header.js';
import { BatchOptimizer } from '../../src/images/batch-optimizer.js';
import { ImageSource } from '../../src/images/source.js';
import { IMAGE_ERROR } from '../../src/images/errors.js';
import { TouroError } from '../../src/errors/errors.js';
import { createTemporaryDirectory } from '../shared/temporary-directory.js';

it('detects an APNG header and bounds PNG chunk inspection', async (t) => {
  const root = await createTemporaryDirectory(t, 'touro-image-headers-');
  const path = join(root, 'cover.png');
  const signature = Buffer.from('89504e470d0a1a0a', 'hex');
  const animation = Buffer.alloc(20);
  animation.writeUInt32BE(8);
  animation.write('acTL', 4, 'ascii');
  await writeFile(path, Buffer.concat([signature, animation]));
  await assert.rejects(validateImageHeader(path, await lstat(path, { bigint: true }), 'png'), {
    code: IMAGE_ERROR.ANIMATED,
  });

  const chunk = Buffer.alloc(12);
  chunk.write('tEXt', 4, 'ascii');
  await writeFile(path, Buffer.concat([signature, ...Array(4097).fill(chunk)]));
  await assert.rejects(validateImageHeader(path, await lstat(path, { bigint: true }), 'png'), {
    code: IMAGE_ERROR.INPUT_LIMIT,
  });
});
it('discovers images with sizes for scan and paths for optimization', async (t) => {
  const root = await createTemporaryDirectory(t, 'touro-image-source-');
  const image = join(root, 'cover.JPG');
  await writeFile(image, 'abc');

  const directory = await ImageSource.open(root);
  const records = [{ path: 'cover.JPG', format: 'jpeg', size: 3 }];
  assert.deepEqual(await directory.listImages({ format: 'jpeg' }), records);
  const pathsOnly = [{ path: 'cover.JPG', format: 'jpeg' }];
  assert.deepEqual(await directory.listImages({ includeSize: false }), pathsOnly);
  assert.deepEqual(await directory.listImages({ format: 'png' }), []);
});

it('preserves both paths and removes the temporary file when publication collides', async (t) => {
  const root = await createTemporaryDirectory(t, 'touro-image-output-');
  const source = join(root, 'cover.png');
  const target = join(root, 'cover.webp');
  const original = Buffer.from('original');
  await writeFile(source, original);
  const stats = await lstat(source, { bigint: true });
  await writeFile(target, 'occupied');

  await assert.rejects(replaceImage(source, target, stats, (path) => writeFile(path, 'replacement')), (error) => {
    assert.ok(error instanceof TouroError);
    assert.equal(error.code, IMAGE_ERROR.TARGET_EXISTS);
    assert.deepEqual(error.context, { target });
    assert.equal(error.cause.code, 'EEXIST');
    return true;
  });
  assert.deepEqual(await readFile(source), original);
  assert.equal(await readFile(target, 'utf8'), 'occupied');
  assert.deepEqual((await readdir(root)).sort(), ['cover.png', 'cover.webp']);
});

it('preserves a published variant and the source when another writer claims the next target', async (t) => {
  const root = await realpath(await createTemporaryDirectory(t, 'touro-variant-output-'));
  const source = join(root, 'cover.png');
  const first = join(root, 'cover-q40.webp');
  const second = join(root, 'cover-q80.webp');
  await writeFile(source, 'original');
  const original = await lstat(source, { bigint: true });
  const destination = await lstat(root, { bigint: true });
  await writeImageVariant(source, first, original, destination, (path) => writeFile(path, 'first variant'));
  await assert.rejects(writeImageVariant(source, second, original, destination, async (path) => {
    await writeFile(path, 'second variant');
    await writeFile(second, 'claimed concurrently');
  }), { code: IMAGE_ERROR.TARGET_EXISTS });

  assert.equal(await readFile(source, 'utf8'), 'original');
  assert.equal(await readFile(first, 'utf8'), 'first variant');
  assert.equal(await readFile(second, 'utf8'), 'claimed concurrently');
  assert.deepEqual((await readdir(root)).sort(), ['cover-q40.webp', 'cover-q80.webp', 'cover.png']);
});

it('keeps a source edited during encoding and cleans up the temporary file', async (t) => {
  const root = await createTemporaryDirectory(t, 'touro-image-replace-');
  const source = join(root, 'cover.png');
  await writeFile(source, 'original');
  const stats = await lstat(source, { bigint: true });
  const encode = async (path) => {
    await writeFile(path, 'smaller');
    await writeFile(source, 'updated content');
  };

  await assert.rejects(replaceImage(source, source, stats, encode), {
    code: IMAGE_ERROR.SOURCE_CHANGED,
    context: { source },
  });
  assert.equal(await readFile(source, 'utf8'), 'updated content');
  assert.deepEqual(await readdir(root), ['cover.png']);
});

it('retains a forced target if writing a staged variant fails', async (t) => {
  const root = await realpath(await createTemporaryDirectory(t, 'touro-variant-output-'));
  const source = join(root, 'cover.png');
  const target = join(root, 'cover-q40.webp');
  await writeFile(source, 'original');
  await writeFile(target, 'previous version');
  const original = await lstat(source, { bigint: true });
  const destination = await lstat(root, { bigint: true });

  await assert.rejects(writeImageVariant(source, target, original, destination, async (temporary) => {
    await writeFile(temporary, 'partial output');
    assert.equal(await readFile(target, 'utf8'), 'previous version');
    throw Object.assign(new Error('Write failed'), { code: 'ENOSPC' });
  }, { force: true }), { code: 'ENOSPC' });

  assert.equal(await readFile(source, 'utf8'), 'original');
  assert.equal(await readFile(target, 'utf8'), 'previous version');
  assert.deepEqual((await readdir(root)).sort(), ['cover-q40.webp', 'cover.png']);
});

it('plans a batch and aggregates results with an injected processor', async (t) => {
  const root = await createTemporaryDirectory(t, 'touro-image-batch-');
  for (const name of ['cover.jpg', 'cover.png', 'hero.jpeg', 'icon.png']) {
    await writeFile(join(root, name), 'abc');
  }

  const processed = [];
  const encoderError = new Error('Test encoder failed.');
  const optimizer = new BatchOptimizer(async () => ({
    async optimize(_root, job) {
      assert.equal('size' in job.image, false);
      processed.push(job.targetPath);
      if (job.image.path === 'icon.png') throw encoderError;
      return { status: 'converted', originalSize: 3, finalSize: 2 };
    },
  }));
  const batch = await optimizer.run(root, { format: 'webp' });

  assert.deepEqual(processed, ['hero.webp', 'icon.webp']);
  assert.deepEqual(batch.failures.map(({ path }) => path), ['cover.jpg', 'cover.png', 'icon.png']);
  assert.ok(batch.failures[0].error instanceof TouroError);
  assert.equal(batch.failures[0].error.code, IMAGE_ERROR.TARGET_CONFLICT);
  assert.equal(batch.failures[2].error, encoderError);
  assert.equal(batch.results.length, 1);
  assert.deepEqual(batch.summary, { converted: 1, optimized: 0, unchanged: 0, originalSize: 3, finalSize: 2 });
});
