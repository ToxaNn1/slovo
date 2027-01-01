// Jest runs the shell's tests that render (`*.test.tsx`), such as its routes
// under expo-router's test renderer, on Expo's preset for iOS; Vitest runs the
// rest.
import { jestReports } from '@slovo/config/test-reports';

/** The folder of the Edition the tests run as. */
const EDITION = '<rootDir>/../../editions/uk';

export default {
  ...jestReports,
  preset: 'jest-expo/ios',
  testMatch: ['<rootDir>/src/**/*.test.tsx'],
  // The app's Babel config is Metro's own default, so the tests name the same preset.
  transform: { '\\.m?[jt]sx?$': ['babel-jest', { presets: ['babel-preset-expo'] }] },
  // The preset's patterns, with @noble/hashes, the Core's SHA-256, rou3, the router of the
  // API contract served in process by the fake backend, which ship ES modules only.
  transformIgnorePatterns: [
    '/node_modules/(?!(.pnpm|react-native|@react-native|@react-native-community|expo|@expo|@expo-google-fonts|react-navigation|@react-navigation|@sentry/react-native|native-base|standard-navigation|@noble/hashes|@orpc|rou3))',
    '/node_modules/react-native-reanimated/plugin/',
    '/node_modules/@react-native/babel-preset/',
  ],
  moduleNameMapper: {
    // The routes import `src` as `@/…`, as tsconfig.json maps it for Metro.
    '^@/(.*)$': '<rootDir>/src/$1',
    // A plain view in place of the one native view jest-expo has no double for.
    '^expo-glass-effect$': '<rootDir>/jest.glass-effect.js',
    // The app imports its Editions as `slovo-editions`, which Metro writes
    // from the Edition folders; the tests run with the UA Edition alone.
    '^slovo-editions$': '<rootDir>/jest.editions.cjs',
    // The fonts load in Expo Go only, so the tests need none.
    '^slovo-editions/fonts$': '<rootDir>/jest.fonts.cjs',
    // The Word Fonts by family, as asset ids.
    '^slovo-editions/word-fonts$': '<rootDir>/jest.word-fonts.cjs',
    // The Feed Backgrounds by id, as asset ids.
    '^slovo-editions/feed-backgrounds$': '<rootDir>/jest.feed-backgrounds.cjs',
    // The Feed Music by id, as asset ids.
    '^slovo-editions/feed-music$': '<rootDir>/jest.feed-music.cjs',
    // The AppConfig and the splash it names (ADR 0065).
    '^slovo-app/config$': '<rootDir>/../../app/app.json',
    '^slovo-app/splash$': `${EDITION}/decor/splash.json`,
    '^slovo-app/icons$': '<rootDir>/jest.app-icons.cjs',
  },
  resolver: '@slovo/jest-resolver',
  setupFiles: ['./jest.setup.js'],
  // Half the cores, beside Vitest and the other packages turbo runs at once, and a worker
  // past 1 GB is restarted between files, so a run on a loaded machine does not time out.
  maxWorkers: '50%',
  workerIdleMemoryLimit: '1GB',
  // Where CI keeps the transforms from run to run, one cache per shard (.github/workflows/ci.yml).
  cacheDirectory: '<rootDir>/node_modules/.cache/jest',
};
