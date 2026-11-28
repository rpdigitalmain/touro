import { displayPath, formatPercent, formatSize, writeTable } from '../format.js';
import { presentImageFailure } from './errors.js';

const columns = [
  { label: 'QUALITY', align: 'right' },
  { label: 'SIZE', align: 'right' },
  { label: 'REDUCTION', align: 'right' },
  { label: 'FILE' },
];

export function presentComparison(logger, { directory, originalSize, results, failures }) {
  for (const failure of failures) presentImageFailure(logger, failure);

  logger.out(`Original size  ${formatSize(originalSize)}`);
  logger.out(`Destination    ${displayPath(directory)}`);
  logger.out('');
  writeTable(logger, columns, results.map(({ name, quality, size }) => [
    String(quality),
    formatSize(size),
    formatPercent(originalSize - size, originalSize),
    displayPath(name),
  ]));
  if (results.length > 0) logger.out('');
  logger.out(`${results.length} generated, ${failures.length} failed`);
}
