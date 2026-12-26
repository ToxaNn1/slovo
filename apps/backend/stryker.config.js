// Mutation testing over the backend's code (owner, 24.12), on the tests of
// vitest.stryker.config.ts: every test but the deprecated Studio's. They need
// the Postgres of DATABASE_URL, as in CI. `pnpm mutation` runs it.
// The Studio and the admin's procedures are not mutated, nor the entry files
// only a spawned process runs, which export nothing a test could call.
// .github/workflows/mutation.yml runs it weekly in shards (scripts/mutation-shards.mjs);
// packages/core/stryker.config.js is the model.
/** @type {import('@stryker-mutator/core').PartialStrykerOptions} */
export default {
  testRunner: 'vitest',
  vitest: { configFile: 'vitest.stryker.config.ts' },
  plugins: ['@stryker-mutator/vitest-runner'],
  mutate: [
    'src/**/*.ts',
    '!src/**/*.test.ts',
    '!src/test-support.ts',
    '!src/**/*-test-support.ts',
    '!src/**/fake-*.ts',
    '!src/**/*.d.ts',
    '!src/studio/**',
    '!src/admin/**',
    '!src/main.ts',
    '!src/collection-links/collection-links-command.ts',
    '!src/content/import-command.ts',
    '!src/content/quote-check-command.ts',
    '!src/database/migrate-command.ts',
    '!src/media/media-import-command.ts',
    '!src/recordings/recordings-command.ts',
    '!src/reports/reports-command.ts',
  ],
  // A static mutant (a module-level value) reruns every test; left out as in the Core.
  // Its tests read the repo's docs two folders up, so the sandbox sits two
  // folders under the repo too.
  tempDirName: '../../.stryker-tmp',
  // The initial run over every test takes minutes.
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
