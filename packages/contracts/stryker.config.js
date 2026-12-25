// Mutation testing over the contracts (owner, 24.12), on the tests of
// vitest.stryker.config.js: every test but the deprecated Studio's. `pnpm mutation` runs it.
// Not mutated: the Studio's and the admin's contracts, the Edition strings'
// schemas (UI copy) but for their helpers, and describe-command.ts, a script
// that exports nothing (its logic, breakingChanges and describeApi, is tested here).
// .github/workflows/mutation.yml runs it weekly in shards (scripts/mutation-shards.mjs);
// packages/core/stryker.config.js is the model.
/** @type {import('@stryker-mutator/core').PartialStrykerOptions} */
export default {
  testRunner: 'vitest',
  vitest: { configFile: 'vitest.stryker.config.js' },
  plugins: ['@stryker-mutator/vitest-runner'],
  mutate: [
    'src/*.ts',
    'src/api/*.ts',
    'src/edition-strings/dates.ts',
    'src/edition-strings/shared.ts',
    '!src/**/*.test.ts',
    '!src/**/test-support.ts',
    '!src/**/*.d.ts',
    '!src/studio*.ts',
    '!src/admin-api.ts',
    '!src/api/admin*.ts',
    '!src/api/describe-command.ts',
  ],
  // A static mutant (a module-level value) reruns every test; left out as in the Core.
  ignoreStatic: true,
  incremental: true,
  incrementalFile: 'reports/stryker-incremental.json',
  reporters: ['html', 'clear-text', 'json', 'progress'],
  htmlReporter: { fileName: 'reports/mutation/mutation.html' },
  jsonReporter: { fileName: 'reports/mutation/mutation.json' },
  // No floor yet: it is set once the first full run gives the score.
  thresholds: { high: 80, low: 60, break: null },
};
