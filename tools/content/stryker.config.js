// Mutation testing over the content tool (owner, 24.12). `pnpm mutation` runs it.
// .github/workflows/mutation.yml runs it weekly in shards (scripts/mutation-shards.mjs);
// packages/core/stryker.config.js is the model.
/** @type {import('@stryker-mutator/core').PartialStrykerOptions} */
export default {
  testRunner: 'vitest',
  vitest: { configFile: 'vitest.config.js' },
  plugins: ['@stryker-mutator/vitest-runner'],
  // cli.ts and tool-commands.ts are the CLI's wiring to the terminal, the
  // environment and the real backends; only a spawned CLI runs them.
  mutate: [
    'src/**/*.ts',
    '!src/**/*.test.ts',
    '!src/test-support.ts',
    '!src/**/*.d.ts',
    '!src/cli.ts',
    '!src/tool-commands.ts',
  ],
  // A static mutant (a module-level value) reruns every test; left out as in the Core.
  // The tool finds the Editions three folders up from its src/, so the
  // sandbox sits two folders under the repo too.
  tempDirName: '../../.stryker-tmp',
  ignoreStatic: true,
  incremental: true,
  incrementalFile: 'reports/stryker-incremental.json',
  reporters: ['html', 'clear-text', 'json', 'progress'],
  htmlReporter: { fileName: 'reports/mutation/mutation.html' },
  jsonReporter: { fileName: 'reports/mutation/mutation.json' },
  // No floor yet: it is set once the first full run gives the score.
  thresholds: { high: 80, low: 60, break: null },
};
