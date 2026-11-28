import { InvalidArgumentError, Option } from 'commander';
import { PARTIAL_FAILURE } from '../constants/application.js';
import { IMAGE_FORMATS } from '../constants/images.js';
import { defaults, isQuality, qualityRange } from '../config/configuration.js';
import { BatchOptimizer } from '../images/batch-optimizer.js';
import { ImageProcessor } from '../images/processor.js';
import { TouroError } from '../errors/errors.js';
import { presentOptimization } from '../terminal/presenters/optimization.js';
import { runOperation } from './operation.js';
import { addProcessingOptions, processingControls } from './processing-options.js';

function parseQuality(value) {
  const quality = Number(value);
  if (!/^\d+$/.test(value) || !isQuality(quality)) {
    throw new InvalidArgumentError(`Quality must be an integer from ${qualityRange.min} to ${qualityRange.max}.`);
  }
  return quality;
}

export function registerOptimization(program, context) {
  const optimizer = new BatchOptimizer(ImageProcessor.create);
  const { min, max } = qualityRange;

  registerOptimizationAction(program, context, optimizer, min, max);
  const command = program.command('optimize').description('Optimize images in a directory');
  registerOptimizationAction(command, context, optimizer, min, max);
}

function registerOptimizationAction(command, context, optimizer, min, max) {
  addProcessingOptions(command)
    .argument('[directory]', 'Directory to optimize recursively')
    .addOption(new Option('--format <format>', 'Convert images to this format').choices(IMAGE_FORMATS))
    .option('-q, --quality <number>', `JPEG and WebP quality from ${min} to ${max} (default: ${defaults.optimize.quality})`, parseQuality)
    .action(async (directory, { format, quality }, current) => {
      const controls = processingControls(current);
      format ??= current.parent?.opts().format;
      quality ??= current.parent?.opts().quality;
      const { configuration, logger } = await context({ optimize: { directory, format, quality } });
      const { directory: path } = configuration.optimize;
      const options = { ...configuration.optimize, ...configuration.discovery, encoding: configuration.encoding, ...controls };
      const batch = await runOperation('optimize', path, () => optimizer.run(path, options));

      presentOptimization(logger, batch);
      if (batch.failures.length > 0) {
        throw new TouroError(PARTIAL_FAILURE, { context: { failed: batch.failures.length } });
      }
    });
}
