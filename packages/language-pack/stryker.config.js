// Mutation testing over the Language Pack's build (owner, 24.12). `pnpm mutation` runs it.
// .github/workflows/mutation.yml runs it weekly in shards (scripts/mutation-shards.mjs);
// packages/core/stryker.config.js is the model.
/** @type {import('@stryker-mutator/core').PartialStrykerOptions} */
export default {
  testRunner: 'vitest',
  vitest: { configFile: 'vitest.stryker.config.js' },
  plugins: ['@stryker-mutator/vitest-runner'],
  mutate: ['src/**/*.ts', '!src/**/*.test.ts', '!src/test-support.ts', '!src/**/*.d.ts'],
  // A static mutant (a module-level value) reruns every test; left out as in the Core.
  // The pack's code finds the repo three folders up from its src/
  // (edition-folder.ts), so the sandbox sits two folders under the repo too.
  tempDirName: '../../.stryker-tmp',
  // Its tests build real Language Packs, which the instrumented code makes
  // slow: the initial run takes minutes.
  dryRunTimeoutMinutes: 30,
  ignoreStatic: true,
  incremental: true,
  incrementalFile: 'reports/stryker-incremental.json',
  reporters: ['html', 'clear-text', 'json', 'progress'],
  htmlReporter: { fileName: 'reports/mutation/mutation.html' },
  jsonReporter: { fileName: 'reports/mutation/mutation.json' },
  // No floor yet: it is set once the first full run gives the score.
  thresholds: { high: 80, low: 60, break: null },
};
