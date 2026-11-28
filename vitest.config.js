import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.js'],
    // Each standalone CLI process checks its native runtime cache before processing images.
    ...(process.env.CLI_EXE ? { testTimeout: 30_000 } : {}),
  },
});
