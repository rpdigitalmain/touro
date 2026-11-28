import { resolve } from 'node:path';
import { InvalidArgumentError, Option } from 'commander';
import { defaults, isQuality, isQualityList, qualityRange } from '../config/configuration.js';
import { EXIT_CODE, PARTIAL_FAILURE } from '../constants/application.js';
import { TouroError } from '../errors/errors.js';
import { compareImage, comparisonFormats } from '../images/compare.js';
import { ImageProcessor } from '../images/processor.js';
import { presentComparison } from '../terminal/presenters/comparison.js';
import { runOperation } from './operation.js';
import { addProcessingOptions, processingControls } from './processing-options.js';

export function parseComparisonQualities(value) {
  const qualities = value.split(',').map((part) => {
    const text = part.trim();
    const quality = Number(text);
    if (!/^\d+$/.test(text) || !isQuality(quality)) {
      throw new InvalidArgumentError(`Qualities must be comma-separated integers from ${qualityRange.min} to ${qualityRange.max}.`);
    }
    return quality;
  });
  if (!isQualityList(qualities)) {
    throw new InvalidArgumentError('Qualities must not contain duplicates.');
  }
  return qualities;
}

export function registerCompare(program, context) {
  addProcessingOptions(program.command('compare'))
    .description('Generate quality variants of one image and keep the original')
    .argument('<image>', 'JPEG, PNG, or WebP image to compare')
    .addOption(new Option('--format <format>', 'Output format (defaults to WebP for PNG, otherwise the source format)')
      .choices(comparisonFormats))
    .option('--qualities <list>', `Comma-separated JPEG or WebP quality levels (default: ${defaults.compare.qualities.join(',')})`,
      parseComparisonQualities)
    .option('--output-dir <directory>', `Destination directory (default: ${defaults.compare.outputDirectory} beside the image)`)
    .action(async (image, { format: requestedFormat, qualities, outputDir }, command) => {
      const controls = processingControls(command);
      const format = requestedFormat ?? program.opts().format;
      if (format !== undefined && !comparisonFormats.includes(format)) {
        command.error('Compare output format must be jpeg or webp.', { exitCode: EXIT_CODE.INVALID_USAGE });
      }
      if (outputDir !== undefined && !outputDir.trim()) {
        command.error('Compare output directory must be a non-empty path.', { exitCode: EXIT_CODE.INVALID_USAGE });
      }
      // Resolve explicit paths here so --output-dir .touro-compare stays relative to the working directory.
      const { configuration, logger } = await context({
        compare: { qualities, outputDirectory: outputDir === undefined ? undefined : resolve(outputDir) },
      });
      const { compare, encoding } = configuration;
      if (controls.force && !controls.dryRun) logger.info('Matching comparison files will be replaced.');
      const comparison = await runOperation('compare', image, () =>
        compareImage(image, { ...compare, format, encoding, ...controls }, ImageProcessor.create));
      presentComparison(logger, comparison);
      if (comparison.failures.length > 0) {
        throw new TouroError(PARTIAL_FAILURE, { context: { failed: comparison.failures.length } });
      }
    });
}
