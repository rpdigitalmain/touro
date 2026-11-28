import { lstat, mkdir, realpath } from 'node:fs/promises';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { defaults } from '../config/configuration.js';
import { IMAGE_EXTENSIONS, IMAGE_FORMAT } from '../constants/images.js';
import { TouroError } from '../errors/errors.js';
import { IMAGE_ERROR } from './errors.js';
import { checkSource, statIfExists, targetExists } from './file-state.js';
import { imageFormatFor } from './formats.js';
import { backupImage, checkVariantTarget, writeImageVariant } from './replace.js';

export const comparisonFormats = Object.freeze([IMAGE_FORMAT.JPEG, IMAGE_FORMAT.WEBP]);

async function planVariants(variants, sourceStats, { force, skipExisting, canSkip }) {
  const ready = [];
  const conflicts = [];
  const failures = [];
  let skipped = 0;

  for (const variant of variants) {
    const { target } = variant;
    if (force) {
      const existing = await checkVariantTarget(target, sourceStats);
      ready.push({ ...variant, action: existing ? 'replace' : 'create' });
      continue;
    }
    if (!await targetExists(target)) {
      ready.push({ ...variant, action: 'create' });
      continue;
    }
    if (!skipExisting) {
      conflicts.push(target);
      continue;
    }
    if (await canSkip(target)) {
      skipped++;
      continue;
    }
    const error = new TouroError(IMAGE_ERROR.INVALID_EXISTING_OUTPUT, { context: { target } });
    failures.push({ path: target, error });
  }

  if (conflicts.length > 0) {
    throw new TouroError(IMAGE_ERROR.COMPARISON_TARGETS_EXIST, { context: { targets: conflicts } });
  }
  return { ready, failures, skipped };
}

export async function compareImage(path, {
  format,
  qualities = defaults.compare.qualities,
  outputDirectory = defaults.compare.outputDirectory,
  encoding,
  force = false,
  ...controls
}, createProcessor) {
  const input = resolve(path);
  const inputStats = await lstat(input, { bigint: true });
  if (!inputStats.isFile()) throw new TouroError(IMAGE_ERROR.NOT_REGULAR, { context: { source: input } });
  const source = await realpath(input);
  const inputFormat = imageFormatFor(source);
  const outputFormat = format ?? (inputFormat === IMAGE_FORMAT.PNG ? IMAGE_FORMAT.WEBP : inputFormat);
  const processor = await createProcessor(encoding, controls);
  const { stats: sourceStats, encode } = await processor.prepare(source, inputFormat);
  // Make sure the resolved path still points to the originally inspected file.
  checkSource(input, inputStats, sourceStats);
  const { dryRun, skipExisting, backup } = controls;

  // Keep the generated default beside the source. Explicit CLI paths arrive resolved.
  const destination = outputDirectory === defaults.compare.outputDirectory
    ? join(dirname(source), outputDirectory)
    : resolve(outputDirectory);
  if (!dryRun) await mkdir(destination, { recursive: true });
  const destinationStats = await statIfExists(destination);
  if (destinationStats && !destinationStats.isDirectory()) {
    throw new TouroError(IMAGE_ERROR.INVALID_DESTINATION, { context: { target: destination } });
  }
  const directory = destinationStats ? await realpath(destination) : destination;

  const stem = basename(source, extname(source));
  const [extension] = IMAGE_EXTENSIONS[outputFormat];
  const variants = qualities.map((quality) => {
    const name = `${stem}-q${quality}${extension}`;
    return { quality, name, target: join(directory, name) };
  });
  // Check every target first so known conflicts can be reported before writing any variants.
  const { ready, failures, skipped } = await planVariants(variants, sourceStats, {
    force,
    skipExisting,
    canSkip: (target) => processor.canSkip(target, outputFormat, controls),
  });

  const results = [];
  let backupPath;
  // Back up the shared source once, after encoding succeeds and before publishing the first variant.
  const backUpSource = backup ? async () => {
    backupPath ??= await backupImage(dirname(source), basename(source), sourceStats, { dryRun });
  } : undefined;
  for (const { quality, name, target, action } of ready) {
    try {
      let output;
      const encodeVariant = async (temporary) => {
        output = await encode(temporary, outputFormat, quality, controls);
      };
      if (dryRun) {
        await encodeVariant();
        checkSource(source, sourceStats, await lstat(source, { bigint: true }));
        await backUpSource?.();
      } else {
        await writeImageVariant(source, target, sourceStats, destinationStats, encodeVariant, {
          force,
          beforePublish: backUpSource,
        });
      }
      results.push({
        name, quality, size: output.size, encodedQuality: output.quality, verified: output.verified,
        ...(dryRun ? { action } : {}),
      });
    } catch (error) {
      failures.push({ path: target, error });
    }
  }
  return {
    directory, originalSize: Number(sourceStats.size), results, failures, skipped, dryRun, skipExisting,
    ...(dryRun && backupPath ? { backupPath } : {}),
  };
}
