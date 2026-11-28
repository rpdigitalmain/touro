import { registerCompare } from './compare.js';
import { registerInfo } from './info.js';
import { registerInit } from './init.js';
import { registerOptimization } from './optimize.js';
import { registerScan } from './scan.js';

/** Register new commands here; order controls `--help` output. */
export function registerCommands(program, context) {
  registerInfo(program, context);
  registerScan(program, context);
  registerCompare(program, context);
  registerInit(program);
  registerOptimization(program, context);
}
