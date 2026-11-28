import { InvalidArgumentError } from 'commander';
import { EXIT_CODE } from '../constants/application.js';

export function parseMaxSize(value) {
  const match = /^(\d+(?:\.\d+)?)(B|KB|MB)?$/i.exec(value);
  const units = { B: 1, KB: 1000, MB: 1000000 };
  const bytes = match && Math.floor(Number(match[1]) * units[(match[2] ?? 'B').toUpperCase()]);
  if (!Number.isSafeInteger(bytes) || bytes < 1) throw new InvalidArgumentError('Use a positive size in B, KB, or MB.');
  return bytes;
}

export function parseResize(value) {
  const match = /^(\d+)x(\d+)$/i.exec(value);
  const [width, height] = match ? match.slice(1).map(Number) : [];
  if (![width, height].every((size) => Number.isInteger(size) && size > 0 && size <= 2147483647)) {
    throw new InvalidArgumentError('Use positive dimensions as WIDTHxHEIGHT.');
  }
  return { width, height };
}

export function addProcessingOptions(command) {
  return command
    .option('--dry-run', 'Encode in memory and report the changes')
    .option('--backup', 'Copy originals into .touro-backup before publishing')
    .option('--skip-existing', 'Skip valid existing outputs')
    .option('--force', 'Replace existing output files')
    .option('--verify', 'Decode and check outputs before publishing')
    .option('--keep-metadata', 'Keep metadata supported by the output format')
    .option('--strip-metadata', 'Remove EXIF, XMP, IPTC, and ICC metadata')
    .option('--max-size <size>', 'Require an output size in B, KB, or MB', parseMaxSize)
    .option('--resize <dimensions>', 'Fit within WIDTHxHEIGHT without enlargement', parseResize);
}

export function processingControls(command) {
  const { dryRun, backup, skipExisting, force, verify, keepMetadata, stripMetadata, maxSize, resize } = command.optsWithGlobals();
  if (force && skipExisting) {
    command.error('--skip-existing cannot be used with --force.', { exitCode: EXIT_CODE.INVALID_USAGE });
  }
  if (keepMetadata && stripMetadata) {
    command.error('--keep-metadata cannot be used with --strip-metadata.', { exitCode: EXIT_CODE.INVALID_USAGE });
  }
  return { dryRun, backup, skipExisting, force, verify, keepMetadata, stripMetadata, maxSize, resize };
}
