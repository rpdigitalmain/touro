import { displayPath, formatPercent, formatSize, writeTable } from '../format.js';
import { IMAGE_STATUS } from '../../constants/images.js';
import { presentImageFailure } from './errors.js';

const columns = [
  { label: 'FORMAT', minWidth: 11 },
  { label: 'ORIGINAL', minWidth: 9, align: 'right' },
  { label: 'FINAL', minWidth: 9, align: 'right' },
  { label: 'SAVED', minWidth: 10, align: 'right' },
  { label: 'REDUCTION', align: 'right' },
  { label: 'PATH' },
];

export function presentOptimization(logger, { results, failures, summary, skipped = 0, dryRun, skipExisting }) {
  for (const failure of failures) {
    presentImageFailure(logger, failure);
  }

  const { originalSize: original, finalSize: final } = summary;
  if (dryRun) logger.out('Dry run. Encoded sizes are measured in memory.');
  const displaySize = dryRun ? (size) => `${size} B` : formatSize;
  const rows = results.map((result) => {
    const from = result.inputFormat.toUpperCase();
    const format = result.status === IMAGE_STATUS.CONVERTED ? `${from} → ${result.outputFormat.toUpperCase()}` : from;
    const saved = result.originalSize - result.finalSize;
    const size = `${saved < 0 ? '-' : ''}${formatSize(Math.abs(saved))}`;
    return [
      format,
      displaySize(result.originalSize),
      displaySize(result.finalSize),
      size,
      formatPercent(saved, result.originalSize),
      [
        dryRun ? `would ${result.action} ` : '',
        displayPath(result.targetPath),
        dryRun && result.action === 'keep' ? ` (encoded ${displaySize(result.encodedSize)})` : '',
        result.quality !== undefined ? ` (quality ${result.quality})` : '',
        result.verified ? ' [verified]' : '',
      ].join(''),
    ];
  });
  writeTable(logger, columns, rows);
  if (dryRun) {
    for (const { backupPath, path, status } of results) {
      if (backupPath) logger.out(`Would back up ${displayPath(path)} to ${displayPath(backupPath)}`);
      if (status === IMAGE_STATUS.CONVERTED) logger.out(`Would remove ${displayPath(path)} after publishing its conversion`);
    }
  }

  const total = results.length + failures.length;
  if (results.length > 0) logger.out('');
  logger.out(`${total} ${total === 1 ? 'image' : 'images'} processed`);
  if (skipExisting) logger.out(`${skipped} skipped`);
  logger.out(`${summary[IMAGE_STATUS.OPTIMIZED]} optimized · ${summary[IMAGE_STATUS.CONVERTED]} converted · ${summary[IMAGE_STATUS.UNCHANGED]} unchanged · ${failures.length} failed`);
  logger.out('');
  const saved = original - final;
  const comparison = `${formatSize(original)} → ${formatSize(final)}`;
  const percent = formatPercent(Math.abs(saved), original);
  logger.out(`${comparison} · ${formatSize(Math.abs(saved))} ${saved >= 0 ? 'saved' : 'added'} (${percent})`);
}
