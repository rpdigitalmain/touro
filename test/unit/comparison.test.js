import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { parseComparisonQualities } from '../../src/commands/compare.js';
import { presentComparison } from '../../src/terminal/presenters/comparison.js';

describe('comparison qualities', () => {
  it('preserves the requested order and accepts the inclusive bounds', () => {
    assert.deepEqual(parseComparisonQualities('100, 1, 45'), [100, 1, 45]);
  });

  it.each(['', '  ', '1,', '1,,2', '0,80', '101', '8.5', '-4', '1e2', '0x40'])(
    'rejects invalid quality list %j',
    (value) => assert.throws(() => parseComparisonQualities(value), /comma-separated integers from 1 to 100/),
  );

  it('rejects duplicate numeric values', () => {
    assert.throws(() => parseComparisonQualities('40, 040'), /duplicates/);
  });
});

it('reports reductions and increases against the original size', () => {
  const lines = [];
  presentComparison({ out: (line) => lines.push(line) }, {
    directory: 'variants',
    originalSize: 100,
    results: [{ name: 'photo-q40.webp', quality: 40, size: 60 }, { name: 'photo-q90.webp', quality: 90, size: 115 }],
    failures: [],
  });
  const report = lines.join('\n');
  assert.match(report, /Original size +100 B/);
  assert.match(report, /40 +60 B +40\.0% +photo-q40\.webp/);
  assert.match(report, /90 +115 B +-15\.0% +photo-q90\.webp/);
});
