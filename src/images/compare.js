import { lstat, mkdir, realpath } from 'node:fs/promises';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { defaults } from '../config/configuration.js';
import { IMAGE_EXTENSIONS, IMAGE_FORMAT } from '../constants/images.js';
import { TouroError } from '../errors/errors.js';
import { IMAGE_ERROR } from './errors.js';
import { checkSource, statIfExists, targetExists } from './file-state.js';
import { imageFormatFor } from './formats.js';
import { ImageProcessor } from './processor.js';
import { backupImage, checkVariantTarget, writeImageVariant } from './replace.js';

export const comparisonFormats = Object.freeze([IMAGE_FORMAT.JPEG, IMAGE_FORMAT.WEBP]);

export async function compareImage(path, {
  format,
  qualities = defaults.compare.qualities,
  outputDirectory = defaults.compare.outputDirectory,
  encoding,
  force = false,
  ...controls
}) {
  const input = resolve(path);
  const inputStats = await lstat(input, { bigint: true });
  if (!inputStats.isFile()) throw new TouroError(IMAGE_ERROR.NOT_REGULAR, { context: { source: input } });
  const source = await realpath(input);
  const inputFormat = imageFormatFor(source);
  const outputFormat = format ?? (inputFormat === IMAGE_FORMAT.PNG ? IMAGE_FORMAT.WEBP : inputFormat);
  const processor = await ImageProcessor.create(encoding, controls);
  const { stats, encode } = await processor.prepare(source, inputFormat);
  checkSource(input, inputStats, stats);

  // Keep the generated default beside the source. Explicit CLI paths arrive resolved.
  const destination = outputDirectory === defaults.compare.outputDirectory
    ? join(dirname(source), outputDirectory)
    : resolve(outputDirectory);
  if (!controls.dryRun) await mkdir(destination, { recursive: true });
  const destinationStats = await statIfExists(destination);
  if (destinationStats && !destinationStats.isDirectory()) {
    throw new TouroError(IMAGE_ERROR.INVALID_DESTINATION, { context: { target: destination } });
  }
  const directory = destinationStats ? await realpath(destination) : destination;

  const stem = basename(source, extname(source));
  const [extension] = IMAGE_EXTENSIONS[outputFormat];
  const jobs = qualities.map((quality) => {
    const name = `${stem}-q${quality}${extension}`;
    return { quality, name, target: join(directory, name) };
  });
  const conflicts = [];
  let skipped = 0;
  const existing = new Set();
  const unavailable = new Set();
  const failures = [];
  for (const { target } of jobs) {
    if (force) {
      if (await checkVariantTarget(target, stats)) existing.add(target);
    } else if (await targetExists(target)) {
      if (!controls.skipExisting) conflicts.push(target);
      else {
        unavailable.add(target);
        if (await processor.canSkip(target, outputFormat, controls)) skipped++;
        else failures.push({ path: target, error: new TouroError(IMAGE_ERROR.INVALID_EXISTING_OUTPUT, { context: { target } }) });
      }
    }
  }
  if (conflicts.length > 0) {
    throw new TouroError(IMAGE_ERROR.COMPARISON_TARGETS_EXIST, { context: { targets: conflicts } });
  }

  const results = [];
  let backupPath;
  const beforePublish = controls.backup ? async () => {
    if (backupPath === undefined) {
      backupPath = await backupImage(dirname(source), basename(source), stats, { dryRun: controls.dryRun });
    }
  } : undefined;
  for (const { quality, name, target } of jobs) {
    if (unavailable.has(target)) continue;
    try {
      let encoded;
      if (controls.dryRun) {
        encoded = await encode(undefined, outputFormat, quality, controls);
        checkSource(source, stats, await lstat(source, { bigint: true }));
        await beforePublish?.();
      } else {
        await writeImageVariant(source, target, stats, destinationStats, async (temporary) => {
          encoded = await encode(temporary, outputFormat, quality, controls);
        }, { force, beforePublish });
      }
      results.push({
        name, quality, size: encoded.size, encodedQuality: encoded.quality, verified: encoded.verified,
        ...(controls.dryRun ? { action: existing.has(target) ? 'replace' : 'create' } : {}),
      });
    } catch (error) {
      failures.push({ path: target, error });
    }
  }
  return {
    directory, originalSize: Number(stats.size), results, failures,
    skipped, dryRun: controls.dryRun, skipExisting: controls.skipExisting,
    ...(controls.dryRun && backupPath ? { backupPath } : {}),
  };
}
