import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';

import { EasBlock, GitHubBlocks, Source } from '../components/development/blocks';
import { OwnerChecks } from '../components/owner-checks';
import { Loading, Skeleton, SkeletonCard } from '../components/ui/skeleton';
import { developmentQuery } from '../queries';
import { sectionAt } from '../sections';

const section = sectionAt('/development');

export const Route = createFileRoute('/development')({
  component: Development,
});

/**
 * Розробка: GitHub's pull requests, CI on `main`, version progress and
 * releases, and the newest EAS builds, each source with the time of its data.
 * One repository and one app (ADR 0065): the Edition filter does not apply.
 */
function Development() {
  const development = useQuery(developmentQuery);
  // A failed read leaves both sources unavailable, as a source down does.
  const { github, eas } = development.data ?? {
    github: { state: 'unavailable' },
    eas: { state: 'unavailable' },
  };
  return (
    <section aria-label={section.title} className="flex flex-col gap-8">
      <OwnerChecks />
      {development.isPending ? (
        <Loading className="flex flex-col gap-8">
          {(['GitHub', 'EAS'] as const).map((name) => (
            <div key={name} className="flex flex-col gap-3.5">
              <Skeleton className="mx-1 h-7 w-28 rounded-full" />
              {name === 'GitHub' ? (
                <div className="grid items-start gap-[18px] min-[760px]:grid-cols-2 min-[1100px]:grid-cols-3">
                  <SkeletonCard shape="list" rows={3} />
                  <SkeletonCard shape="bars" />
                  <SkeletonCard shape="text" rows={4} />
                  <SkeletonCard shape="list" rows={2} />
                </div>
              ) : (
                <div className="grid items-start gap-[18px] min-[1100px]:grid-cols-[360px_minmax(0,1fr)]">
                  <SkeletonCard shape="donut" />
                  <SkeletonCard shape="table" rows={5} />
                </div>
              )}
            </div>
          ))}
        </Loading>
      ) : (
        <>
          <Source name="GitHub" read={github}>
            {github.state === 'ok' && (
              <GitHubBlocks read={github} {...(eas.state === 'ok' ? { builds: eas.builds } : {})} />
            )}
          </Source>
          <Source name="EAS" read={eas}>
            {eas.state === 'ok' && <EasBlock read={eas} />}
          </Source>
        </>
      )}
    </section>
  );
}
