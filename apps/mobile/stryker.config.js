// Mutation testing over the app's logic that Vitest covers (owner, 24.12):
// no screens, components or hooks (Jest renders those) and nothing the Vitest
// tests never load. A new module the Vitest tests cover is added here by name.
// `pnpm mutation` runs it.
// .github/workflows/mutation.yml runs it weekly in shards (scripts/mutation-shards.mjs);
// packages/core/stryker.config.js is the model.
/** @type {import('@stryker-mutator/core').PartialStrykerOptions} */
export default {
  testRunner: 'vitest',
  vitest: { configFile: 'vitest.config.js' },
  plugins: ['@stryker-mutator/vitest-runner'],
  mutate: [
    // The build: the app config, the OTA plan and the config plugins.
    'app.config.ts',
    'ota-plan.ts',
    'plugins/*.ts',
    '!plugins/*.test.ts',
    // The app's modules that hold no React.
    'src/account/account-texts.ts',
    'src/account/apple-sign-in-sheet.ts',
    'src/account/google-sign-in-sheet.ts',
    'src/account/session-store.ts',
    'src/analytics/posthog-analytics.ts',
    'src/api.ts',
    'src/content-update/launch-pack.ts',
    'src/content-update/pack-connection.ts',
    'src/content-update/pack-content-store.ts',
    'src/device/device-clock.ts',
    'src/device/native-module.ts',
    'src/diagnostics/crash-reports.ts',
    'src/diagnostics/log.ts',
    'src/diagnostics/personal-data.ts',
    'src/edition/edition-link.ts',
    'src/edition/registry.ts',
    'src/entries/app-intents.ts',
    'src/entries/pronunciation.ts',
    'src/feed/feed-ahead.ts',
    'src/feed/today-text.ts',
    'src/foreground/foreground-reports.ts',
    'src/foreground/foreground.ts',
    'src/foreground/next-local-day.ts',
    'src/game/game-modes.ts',
    'src/keep.ts',
    'src/media/illustration-source.ts',
    'src/media/indexed-media-cache.ts',
    'src/media/media-fetcher.ts',
    'src/media/recording-source.ts',
    'src/mix/hidden-screen.ts',
    'src/mix/hide-choice.ts',
    'src/mix/mix-summary.ts',
    'src/notifications/notification-scheduler.ts',
    'src/notifications/notifications-summary.ts',
    'src/open-screen.ts',
    'src/opening.ts',
    'src/saved/collection-refusal.ts',
    'src/saved/collections-screen.ts',
    'src/saved/list-header.ts',
    'src/saved/menu-follow-up.ts',
    'src/share/share-card.ts',
    'src/share/share-file.ts',
    'src/shell/intl-polyfill.ts',
    'src/shown.ts',
    'src/sounds/recording-player.ts',
    'src/sounds/sound-engine.ts',
    'src/spotlight/spotlight-hand-over.ts',
    'src/spotlight/spotlight-index.ts',
    'src/sync/background-sync.ts',
    'src/sync/sync-status.ts',
    'src/user-state/user-state-sqlite.ts',
    'src/widget/widget-snapshot.ts',
  ],
  // A static mutant (a module-level value) reruns every test; left out as in the Core.
  // The app config finds the repo two folders up, so the sandbox sits two
  // folders under the repo too.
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
