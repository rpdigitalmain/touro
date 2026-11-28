import assert from 'node:assert/strict';
import { lstat, readFile, readdir, realpath, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { it } from 'vitest';
import { IMAGE_ERROR } from '../../src/images/errors.js';
import { replaceImage } from '../../src/images/replace.js';
import { verifyOutput } from '../../src/images/verify.js';
import { createTemporaryDirectory } from '../shared/temporary-directory.js';

it('leaves both original and existing destination intact when staged verification fails', async (t) => {
  sharp.cache(false);
  const root = await realpath(await createTemporaryDirectory(t, 'touro-verify-'));
  const source = join(root, 'sample.png');
  const target = join(root, 'sample.webp');
  const original = await sharp({ create: { width: 6, height: 6, channels: 3, background: '#ff8000' } })
    .png().toBuffer();
  const previous = await sharp(original).webp().toBuffer();
  await writeFile(source, original);
  await writeFile(target, previous);
  const stats = await lstat(source, { bigint: true });

  await assert.rejects(replaceImage(source, target, stats, async (temporary) => {
    await writeFile(temporary, original);
    await verifyOutput(sharp, temporary, 'webp');
  }, { force: true }), { code: IMAGE_ERROR.VERIFICATION_FAILED });

  assert.deepEqual(await readFile(source), original);
  assert.deepEqual(await readFile(target), previous);
  assert.deepEqual((await readdir(root)).sort(), ['sample.png', 'sample.webp']);
});
