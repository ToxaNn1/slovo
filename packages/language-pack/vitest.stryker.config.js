import { configDefaults, defineConfig, mergeConfig } from 'vitest/config';

import base from './vitest.config.js';

// The tests Stryker runs (stryker.config.js): all but the crossword days over
// the UA Edition's content, which take 7 s plain and past their 120 s on the
// instrumented code, a run of minutes for each mutant they cover. The others
// build packs too, which the instrumented code makes a few times slower.
export default mergeConfig(
  base,
  defineConfig({
    test: {
      exclude: [...configDefaults.exclude, 'src/crossword-days.test.ts'],
      testTimeout: 60_000,
    },
  }),
);
