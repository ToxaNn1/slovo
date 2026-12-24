import { configDefaults, defineConfig, mergeConfig } from 'vitest/config';

import base from './vitest.config.js';

// The tests Stryker runs (stryker.config.js): all but the deprecated Studio's.
export default mergeConfig(
  base,
  defineConfig({
    test: { exclude: [...configDefaults.exclude, 'src/studio*.test.ts'] },
  }),
);
