import { join } from 'node:path';
import { outputPathFor } from './formats.js';
import { ImageSource } from './source.js';
import { PLATFORM } from '../constants/application.js';
import { IMAGE_STATUS } from '../constants/images.js';
import { defaults } from '../config/configuration.js';
import { TouroError } from '../errors/errors.js';
import { IMAGE_ERROR, targetExistsError } from './errors.js';
import { targetExists } from './file-state.js';

export class BatchOptimizer {
  #createProcessor;

  constructor(createProcessor) {
    this.#createProcessor = createProcessor;
  }

  async run(path = defaults.optimize.directory, {
    format, quality = defaults.optimize.quality, excludedDirectories, recursive, encoding, ...controls
  } = {}) {
    const source = await ImageSource.open(path);
    const { root } = source;
    const images = await source.listImages({ includeSize: false, excludedDirectories, recursive });
    const destinations = new Map();
    for (const image of images) {
      const outputFormat = format ?? image.format;
      const targetPath = outputPathFor(image, outputFormat);
      // Windows destinations are generally case-insensitive.
      const key = process.platform === PLATFORM.WINDOWS ? targetPath.toLowerCase() : targetPath;
      if (!destinations.has(key)) destinations.set(key, []);
      destinations.get(key).push({ image, format: outputFormat, targetPath });
    }

    const results = [];
    const failures = [];
    const summary = {
      [IMAGE_STATUS.CONVERTED]: 0,
      [IMAGE_STATUS.OPTIMIZED]: 0,
      [IMAGE_STATUS.UNCHANGED]: 0,
      originalSize: 0,
      finalSize: 0,
    };
    const ready = [];
    for (const group of destinations.values()) {
      const conversions = group.filter((job) => job.format !== job.image.format);
      const candidates = (controls.force || controls.skipExisting) && conversions.length === 1 ? conversions : group;
      for (const job of candidates) {
        try {
          const target = join(root, job.targetPath);
          if (candidates.length > 1) {
            throw new TouroError(IMAGE_ERROR.TARGET_CONFLICT, { context: { target } });
          }
          const existing = job.format !== job.image.format && await targetExists(target);
          if (existing && !controls.force && !controls.skipExisting) {
            throw targetExistsError(target);
          }
          ready.push({ job, existing });
        } catch (error) {
          failures.push({ path: job.image.path, error });
        }
      }
    }

    let skipped = 0;
    if (ready.length > 0) {
      const processor = await this.#createProcessor(encoding, controls);
      for (const { job, existing } of ready) {
        let result;
        try {
          if (existing && controls.skipExisting) {
            const target = join(root, job.targetPath);
            if (!await processor.canSkip(target, job.format, controls)) {
              throw new TouroError(IMAGE_ERROR.INVALID_EXISTING_OUTPUT, { context: { target } });
            }
            skipped++;
            continue;
          }
          result = await processor.optimize(root, job, quality, controls);
        } catch (error) {
          failures.push({ path: job.image.path, error });
          continue;
        }
        results.push(result);
        summary[result.status] += 1;
        summary.originalSize += result.originalSize;
        summary.finalSize += result.finalSize;
      }
    }

    return { results, failures, summary, skipped, dryRun: controls.dryRun, skipExisting: controls.skipExisting };
  }
}
