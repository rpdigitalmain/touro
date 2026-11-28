import { lstat, mkdir, realpath } from 'node:fs/promises';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { defaults } from '../config/configuration.js';
import { IMAGE_EXTENSIONS, IMAGE_FORMAT } from '../constants/images.js';
import { TouroError } from '../errors/errors.js';
import { IMAGE_ERROR } from './errors.js';
import { checkSource, targetExists } from './file-state.js';
import { imageFormatFor } from './formats.js';
import { ImageProcessor } from './processor.js';
import { checkVariantTarget, writeImageVariant } from './replace.js';

export const comparisonFormats = Object.freeze([IMAGE_FORMAT.JPEG, IMAGE_FORMAT.WEBP]);

export async function compareImage(path, {
  format,
  qualities = defaults.compare.qualities,
  outputDirectory = defaults.compare.outputDirectory,
  encoding,
  force = false,
}) {
  const input = resolve(path);
  const inputStats = await lstat(input, { bigint: true });
  if (!inputStats.isFile()) throw new TouroError(IMAGE_ERROR.NOT_REGULAR, { context: { source: input } });
  const source = await realpath(input);
  const inputFormat = imageFormatFor(source);
  const outputFormat = format ?? (inputFormat === IMAGE_FORMAT.PNG ? IMAGE_FORMAT.WEBP : inputFormat);
  const processor = await ImageProcessor.create(encoding);
  const { stats, encode } = await processor.prepare(source, inputFormat);
  checkSource(input, inputStats, stats);

  // Keep the generated default beside the source. Explicit CLI paths arrive resolved.
  const destination = outputDirectory === defaults.compare.outputDirectory
    ? join(dirname(source), outputDirectory)
    : resolve(outputDirectory);
  await mkdir(destination, { recursive: true });
  const destinationStats = await lstat(destination, { bigint: true });
  if (!destinationStats.isDirectory()) {
    throw new TouroError(IMAGE_ERROR.INVALID_DESTINATION, { context: { target: destination } });
  }
  const directory = await realpath(destination);

  const stem = basename(source, extname(source));
  const [extension] = IMAGE_EXTENSIONS[outputFormat];
  const jobs = qualities.map((quality) => {
    const name = `${stem}-q${quality}${extension}`;
    return { quality, name, target: join(directory, name) };
  });
  const conflicts = [];
  for (const { target } of jobs) {
    if (force) await checkVariantTarget(target, stats);
    else if (await targetExists(target)) conflicts.push(target);
  }
  if (conflicts.length > 0) {
    throw new TouroError(IMAGE_ERROR.COMPARISON_TARGETS_EXIST, { context: { targets: conflicts } });
  }

  const results = [];
  const failures = [];
  for (const { quality, name, target } of jobs) {
    try {
      const encodeVariant = (temporary) => encode(temporary, outputFormat, quality);
      const size = await writeImageVariant(source, target, stats, destinationStats, encodeVariant, { force });
      results.push({ name, quality, size });
    } catch (error) {
      failures.push({ path: target, error });
    }
  }
  return { directory, originalSize: Number(stats.size), results, failures };
}
