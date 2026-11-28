import assert from 'node:assert/strict';
import { it } from 'vitest';
import { parseMaxSize, parseResize } from '../../src/commands/processing-options.js';

it.each([['500KB', 500000], ['1.5mb', 1500000], ['51', 51], ['24B', 24]])(
  'parses size %s',
  (input, expected) => assert.equal(parseMaxSize(input), expected),
);

it.each(['0', '-1KB', '5TB', '500KBx', '999999999999999MB'])(
  'rejects size %s',
  (input) => assert.throws(() => parseMaxSize(input), /positive size/),
);

it('parses width and height', () => {
  assert.deepEqual(parseResize('1200x800'), { width: 1200, height: 800 });
});

it.each(['0x5', 'x5', '12.5x20', '50x-1', '99999999999x20'])(
  'rejects dimensions %s',
  (input) => assert.throws(() => parseResize(input), /positive dimensions/),
);
