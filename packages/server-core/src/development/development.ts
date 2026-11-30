import type { Development, EasBuild, Milestone } from '@slovo/contracts/admin-api';

import type { Clock, EasSource, GitHubSource, SourceRead } from '../ports';
import { countPerKyivDay } from '../kyiv-days';
import { cachedRead } from '../sources/cached-source';

/** How long a read of GitHub is kept: five minutes. */
export const GITHUB_TTL_MS = 5 * 60 * 1000;
/** How long a read of EAS is kept: ten minutes. */
export const EAS_TTL_MS = 10 * 60 * 1000;
/** How many of the newest EAS builds Розробка lists. */
const EAS_BUILDS = 10;
/** How many of the newest EAS builds Розробка reads to count the builds per day. */
const EAS_BUILDS_READ = 50;
/** How many Kyiv days, today included, the builds per day cover. */
const BUILD_DAYS = 6;
/** How many of the newest CI runs on `main` Розробка shows. */
const CI_RUNS = 20;
/** The titles of the version milestones: 0.1 to 0.99 and 1.0, alone or before a name (`0.7 Backend`). */
const VERSION = /^(0\.[1-9]\d*|1\.0)(?:\s|$)/;

/** The Розробка section of the admin: GitHub and EAS, each read through a cache. */
export interface DevelopmentOverview {
  overview(): Promise<Development>;
}

/** The version milestones, lowest version first. */
function versionsOf(milestones: readonly Milestone[]): Milestone[] {
  const versions = milestones.flatMap((milestone) => {
    const version = VERSION.exec(milestone.title)?.[1];
    if (version === undefined) return [];
    return [{ milestone, minor: version === '1.0' ? Infinity : Number(version.slice(2)) }];
  });
  return versions.sort((a, b) => a.minor - b.minor).map(({ milestone }) => milestone);
}

/** The builds started on each of the last BUILD_DAYS Kyiv days, oldest first. */
const buildsPerDay = (builds: readonly EasBuild[], now: Date) =>
  countPerKyivDay(
    builds.map((build) => new Date(build.createdAt)),
    now,
    BUILD_DAYS,
  );

export function createDevelopment({
  github,
  eas,
  clock,
}: {
  github: GitHubSource;
  eas: EasSource;
  clock: Clock;
}): DevelopmentOverview {
  const readGitHub = cachedRead(clock, GITHUB_TTL_MS, async () => {
    const [pullRequests, recentCi, milestones, releases] = await Promise.all([
      github.pullRequests(),
      github.recentCi(CI_RUNS),
      github.milestones(),
      github.releases(),
    ]);
    if (!pullRequests.ok || !recentCi.ok || !milestones.ok || !releases.ok) {
      return { ok: false, reason: 'unavailable' } satisfies SourceRead<never>;
    }
    return {
      ok: true,
      value: {
        pullRequests: pullRequests.value,
        mainCi: recentCi.value[0] ?? { state: 'none' },
        recentCi: recentCi.value,
        milestones: versionsOf(milestones.value),
        releases: releases.value,
      },
    } as const;
  });
  const readEas = cachedRead(clock, EAS_TTL_MS, () => eas.latestBuilds(EAS_BUILDS_READ));

  return {
    async overview() {
      const [fromGitHub, fromEas] = await Promise.all([readGitHub(), readEas()]);
      return {
        github: fromGitHub.ok
          ? {
              state: 'ok',
              fetchedAt: fromGitHub.fetchedAt.toISOString(),
              stale: fromGitHub.stale,
              ...fromGitHub.value,
            }
          : { state: 'unavailable' },
        eas: fromEas.ok
          ? {
              state: 'ok',
              fetchedAt: fromEas.fetchedAt.toISOString(),
              stale: fromEas.stale,
              builds: fromEas.value.slice(0, EAS_BUILDS),
              buildsPerDay: buildsPerDay(fromEas.value, fromEas.fetchedAt),
            }
          : { state: 'unavailable' },
      };
    },
  };
}
