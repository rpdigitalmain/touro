import { constants } from 'node:fs';
import { link, lstat, mkdtemp, open, realpath, rename, rm, unlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { PLATFORM } from '../constants/application.js';
import { rethrowAfterCleanup, TouroError } from '../errors/errors.js';
import { IMAGE_ERROR, targetExistsError } from './errors.js';
import { checkSource, sameFile, statIfExists } from './file-state.js';

async function checkSourcePath(source, original) {
  if (await realpath(dirname(source)) !== dirname(source)) {
    throw new TouroError(IMAGE_ERROR.SOURCE_CHANGED, { context: { source } });
  }
  checkSource(source, original, await lstat(source, { bigint: true }));
}

export async function replaceImage(source, target, original, encode) {
  await checkSourcePath(source, original);
  return withStagedImage(dirname(source), encode, async (temporary, output) => {
    if (source === target && output.size >= original.size) return null;
    await publishImage(source, target, original, temporary, output);
    return Number(output.size);
  });
}

export async function checkVariantTarget(target, original) {
  const current = await statIfExists(target);
  if (current && (!current.isFile() || sameFile(current, original))) {
    throw new TouroError(IMAGE_ERROR.UNSAFE_COMPARISON_TARGET, { context: { target } });
  }
}

export async function writeImageVariant(source, target, original, destination, encode, { force = false } = {}) {
  const directory = dirname(target);
  const checkDestination = async () => {
    const current = await lstat(directory, { bigint: true });
    if (!current.isDirectory() || !sameFile(current, destination) || await realpath(directory) !== directory) {
      throw new TouroError(IMAGE_ERROR.DESTINATION_CHANGED, { context: { target } });
    }
  };
  await checkSourcePath(source, original);
  await checkDestination();
  return withStagedImage(directory, encode, async (temporary, output) => {
    await syncImage(temporary, output, original);
    await checkSourcePath(source, original);
    await checkDestination();
    if (force) {
      await checkVariantTarget(target, original);
      await rename(temporary, target);
    } else {
      await linkImage(temporary, target);
    }
    return Number(output.size);
  });
}

async function withStagedImage(directory, encode, publish) {
  const staging = await mkdtemp(join(directory, '.touro-'));
  const temporary = join(staging, 'output');
  const staged = await lstat(staging, { bigint: true });
  const cleanup = async () => {
    if (await realpath(staging) !== staging || !sameFile(await lstat(staging, { bigint: true }), staged)) {
      throw new TouroError(IMAGE_ERROR.SOURCE_CHANGED, { context: { source: staging } });
    }
    await rm(staging, { recursive: true, force: true });
  };
  let finalSize;
  try {
    await encode(temporary);
    const output = await lstat(temporary, { bigint: true });
    if (!output.isFile()) throw new TouroError(IMAGE_ERROR.NOT_REGULAR, { context: { source: temporary } });
    finalSize = await publish(temporary, output);
  } catch (cause) {
    await rethrowAfterCleanup(cause, cleanup);
  }
  await cleanup();
  return finalSize;
}

async function syncImage(temporary, output, original) {
  const flags = constants.O_RDWR | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
  const file = await open(temporary, flags);
  try {
    checkSource(temporary, output, await file.stat({ bigint: true }));
    if (process.platform !== PLATFORM.WINDOWS) await file.chmod(Number(original.mode & 0o777n));
    await file.sync();
  } catch (cause) {
    await rethrowAfterCleanup(cause, () => file.close());
  }
  await file.close();
}

async function publishImage(source, target, original, temporary, output) {
  await syncImage(temporary, output, original);
  await checkSourcePath(source, original);
  if (source === target) {
    await rename(temporary, source);
    return;
  }

  await linkImage(temporary, target);
  try {
    await checkSourcePath(source, original);
    await unlink(source);
  } catch (cause) {
    await rethrowAfterCleanup(cause, async () => {
      if (await realpath(dirname(target)) !== dirname(target)) return;
      const current = await lstat(target, { bigint: true }).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
      });
      if (current && sameFile(current, output)) await unlink(target);
    });
  }
}

async function linkImage(temporary, target) {
  // Publish the complete image atomically without replacing an existing path.
  try {
    await link(temporary, target);
  } catch (error) {
    if (error.code === 'EEXIST') throw targetExistsError(target, error);
    throw error;
  }
}
