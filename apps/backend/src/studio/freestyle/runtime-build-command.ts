import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { RUNTIME_BUILD_FILE, runtimeBuildFromSources } from './runtime-build';

/**
 * `pnpm --filter backend studio:runtime-build`: bakes the free-style
 * runtime's build into `apps/backend` for the image (Dockerfile), which
 * keeps no `packages/studio-scenes` to hash at start.
 */
const repoDir = fileURLToPath(new URL('../../../../../', import.meta.url));
const build = runtimeBuildFromSources(repoDir);
if (build === undefined) {
  process.stderr.write('packages/studio-scenes is missing: no runtime build to bake.\n');
  process.exit(1);
}
writeFileSync(join(repoDir, 'apps/backend', RUNTIME_BUILD_FILE), `${build}\n`);
process.stdout.write(`${build}\n`);
