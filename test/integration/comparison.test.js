import assert from 'node:assert/strict';
import { lstat, mkdir, readFile, readdir, realpath, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { it } from 'vitest';
import { compareImage } from '../../src/images/compare.js';
import { createTemporaryDirectory } from '../shared/temporary-directory.js';

it('preserves the previous variant on an encoder failure and publishes the next quality', async (t) => {
  const root = await realpath(await createTemporaryDirectory(t, 'touro-compare-'));
  const source = join(root, 'photo.png');
  const outputDirectory = join(root, 'out');
  const previousVariant = join(outputDirectory, 'photo-q40.webp');
  const failure = new Error('Encoding failed');
  await mkdir(outputDirectory);
  await writeFile(source, 'original');
  await writeFile(previousVariant, 'previous');

  const createProcessor = async () => ({
    async prepare(path, format) {
      assert.equal(path, source);
      assert.equal(format, 'png');
      return {
        stats: await lstat(path, { bigint: true }),
        async encode(temporary, format, quality) {
          assert.equal(format, 'webp');
          await writeFile(temporary, 'new variant');
          if (quality === 40) throw failure;
          return { size: 11, quality, verified: false };
        },
      };
    },
  });
  const report = await compareImage(source, { qualities: [40, 60], outputDirectory, force: true }, createProcessor);

  assert.deepEqual(report.failures, [{ path: previousVariant, error: failure }]);
  assert.deepEqual(report.results.map(({ name }) => name), ['photo-q60.webp']);
  assert.equal(await readFile(previousVariant, 'utf8'), 'previous');
  assert.equal(await readFile(source, 'utf8'), 'original');
  assert.deepEqual((await readdir(outputDirectory)).sort(), ['photo-q40.webp', 'photo-q60.webp']);
});
