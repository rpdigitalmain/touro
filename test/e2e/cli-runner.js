import { spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll } from 'vitest';

const cli = fileURLToPath(new URL('../../bin/touro.js', import.meta.url));

// Set CLI_EXE to test a standalone executable instead of the Node launcher.
export function createCliRunner() {
  const exe = process.env.CLI_EXE ? resolve(process.env.CLI_EXE) : undefined;
  let cacheHome;

  beforeAll(async () => {
    if (exe) cacheHome = await mkdtemp(join(homedir(), '.touro-cli-test-'));
  });

  afterAll(async () => {
    if (cacheHome) await rm(cacheHome, { recursive: true, force: true });
  });

  function launch(cwd, args, nodeOptions = []) {
    const [command, argv] = exe ? [exe, args] : [process.execPath, [...nodeOptions, cli, ...args]];
    const result = spawnSync(command, argv, {
      cwd,
      encoding: 'utf8',
      env: {
        ...process.env,
        LOCALAPPDATA: cacheHome ?? join(cwd, '.cache'),
        XDG_CACHE_HOME: cacheHome ?? join(cwd, '.cache'),
      },
    });
    if (result.error) throw result.error;
    return { code: result.status, stdout: result.stdout, stderr: result.stderr };
  }

  const runIn = (cwd, ...args) => launch(cwd, args);
  const run = (...args) => runIn(process.cwd(), ...args);
  return { exe, launch, runIn, run };
}
