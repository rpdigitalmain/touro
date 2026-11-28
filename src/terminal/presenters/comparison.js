import { displayPath, formatPercent, formatSize, writeTable } from '../format.js';
import { presentImageFailure } from './errors.js';

const columns = [
  { label: 'QUALITY', align: 'right' },
  { label: 'SIZE', align: 'right' },
  { label: 'REDUCTION', align: 'right' },
  { label: 'FILE' },
];

export function presentComparison(logger, {
  directory, originalSize, results, failures, skipped = 0, dryRun, skipExisting, backupPath,
}) {
  for (const failure of failures) presentImageFailure(logger, failure);

  if (dryRun) logger.out('Dry run. Encoded sizes are measured in memory.');
  const displaySize = dryRun ? (size) => `${size} B` : formatSize;
  logger.out(`Original size  ${displaySize(originalSize)}`);
  logger.out(`Destination    ${displayPath(directory)}`);
  logger.out('');
  writeTable(logger, columns, results.map(({ name, quality, size, encodedQuality, verified, action }) => [
    encodedQuality !== undefined && encodedQuality !== quality ? `${quality} -> ${encodedQuality}` : String(quality),
    displaySize(size),
    formatPercent(originalSize - size, originalSize),
    `${dryRun ? `would ${action} ` : ''}${displayPath(name)}${verified ? ' [verified]' : ''}`,
  ]));
  if (results.length > 0) logger.out('');
  if (backupPath) logger.out(`Would save original to ${displayPath(backupPath)}`);
  logger.out(`${results.length} ${dryRun ? 'simulated' : 'generated'}, ${failures.length} failed`);
  if (skipExisting) logger.out(`${skipped} skipped`);
}
