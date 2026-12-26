// Mutation testing over the sourcing tool (owner, 24.12). `pnpm mutation` runs it.
// .github/workflows/mutation.yml runs it weekly in shards (scripts/mutation-shards.mjs);
// packages/core/stryker.config.js is the model.
/** @type {import('@stryker-mutator/core').PartialStrykerOptions} */
export default {
  testRunner: 'vitest',
  vitest: { configFile: 'vitest.config.js' },
  plugins: ['@stryker-mutator/vitest-runner'],
  // The CLI entry points export nothing and run only as their own process: no test
  // reaches them in-process, so they are left out (owner, 25.12).
  mutate: [
    'src/**/*.ts',
    '!src/**/*.test.ts',
    '!src/test-support.ts',
    '!src/**/*.d.ts',
    '!src/cli.ts',
    '!src/cli-corrections.ts',
    '!src/cli-hrinchenko.ts',
    '!src/cli-idioms.ts',
    '!src/cli-lemmas.ts',
    '!src/cli-synonyms.ts',
  ],
  // A static mutant (a module-level value) reruns every test; left out as in the Core.
  // Type checks are off in the code alone, not in the HTML of the fixtures.
  disableTypeChecks: 'src/**/*.ts',
  ignoreStatic: true,
  incremental: true,
  incrementalFile: 'reports/stryker-incremental.json',
  reporters: ['html', 'clear-text', 'json', 'progress'],
  htmlReporter: { fileName: 'reports/mutation/mutation.html' },
  jsonReporter: { fileName: 'reports/mutation/mutation.json' },
  // No floor yet: it is set once the first full run gives the score.
  thresholds: { high: 80, low: 60, break: null },
};
