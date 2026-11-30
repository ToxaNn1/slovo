import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { adminApi } from '../api';
import { Ring } from './charts';
import { Loading, Skeleton, SkeletonCard } from './ui/skeleton';

const OWNER_CHECKS_KEY = ['owner-checks'];

/** Newest milestone first: `1.0` before `0.10` before `0.9`. */
const byVersionDesc = (a: string, b: string) => {
  const [aMajor = 0, aMinor = 0] = a.split('.').map(Number);
  const [bMajor = 0, bMinor = 0] = b.split('.').map(Number);
  return bMajor - aMajor || bMinor - aMinor;
};

/** A day as «07.11» in Kyiv. */
const dateOf = (iso: string) =>
  new Date(iso).toLocaleDateString('uk-UA', {
    timeZone: 'Europe/Kyiv',
    day: '2-digit',
    month: '2-digit',
  });

/** The Owner checks per version: one click ticks a check, with no reason (ADR 0088). */
export function OwnerChecks() {
  const queryClient = useQueryClient();
  const checks = useQuery({ queryKey: OWNER_CHECKS_KEY, queryFn: () => adminApi.ownerChecks({}) });
  const tick = useMutation({
    mutationFn: (id: number) => adminApi.tickOwnerCheck({ id }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: OWNER_CHECKS_KEY }),
  });

  if (checks.isPending) {
    return (
      <Loading className="flex flex-col gap-3.5">
        <Skeleton className="mx-1 h-7 w-56 rounded-full" />
        <div className="grid items-start gap-[18px] min-[760px]:grid-cols-2 min-[1100px]:grid-cols-3">
          <SkeletonCard shape="text" rows={4} />
          <SkeletonCard shape="text" rows={3} />
        </div>
      </Loading>
    );
  }
  if (!checks.data) return null;
  const { open } = checks.data;
  const versions = [...new Set(checks.data.checks.map(({ version }) => version))].sort(
    byVersionDesc,
  );

  return (
    <section aria-labelledby="owner-checks-title" className="flex flex-col gap-3.5">
      <h2 id="owner-checks-title" className="px-1 font-display text-2xl font-bold">
        Перевірки власника
      </h2>
      {versions.length === 0 && <p className="text-sm text-muted-foreground">Перевірок ще немає</p>}
      <div className="grid gap-[18px] min-[760px]:grid-cols-2 min-[1100px]:grid-cols-3">
        {versions.map((version) => {
          const openCount = open[version] ?? 0;
          const ofVersion = checks.data.checks.filter((check) => check.version === version);
          const share =
            ofVersion.length === 0
              ? 100
              : Math.round(((ofVersion.length - openCount) / ofVersion.length) * 100);
          return (
            <section
              key={version}
              aria-labelledby={`owner-checks-${version}`}
              className="silk-card silk-rise flex flex-col gap-3 rounded-[28px] p-[22px] max-[760px]:rounded-[22px] max-[760px]:p-4"
            >
              <header className="flex items-center gap-3.5 border-b border-grid-line pb-3.5">
                <div className="relative grid size-[54px] place-items-center">
                  <div className="absolute inset-0">
                    <Ring
                      percent={share}
                      gradient={openCount === 0 ? 'mint' : 'violet'}
                      size={54}
                    />
                  </div>
                  <span aria-hidden className="relative font-mono text-[11px] font-semibold">
                    {share}%
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <h3
                    id={`owner-checks-${version}`}
                    className="font-display text-xl leading-none font-bold"
                  >
                    {version}
                  </h3>
                  <p
                    className={`text-xs font-semibold ${openCount === 0 ? 'text-ok' : 'text-warn'}`}
                  >
                    {openCount === 0 ? 'усе перевірено' : `відкрито ${String(openCount)}`}
                  </p>
                </div>
              </header>
              <ul className="flex flex-col">
                {ofVersion.map((check) => (
                  <li key={check.id} className="border-t border-grid-line py-2.5 first:border-t-0">
                    <label className="flex items-start gap-3 text-[13px] font-medium">
                      <input
                        type="checkbox"
                        className="owner-check mt-px size-[18px] flex-none"
                        checked={check.ticked !== null}
                        disabled={check.ticked !== null || tick.isPending}
                        onChange={() => {
                          tick.mutate(check.id);
                        }}
                      />
                      <span className="flex flex-col gap-0.5">
                        <span>{check.text}</span>
                        {check.ticked && (
                          <span className="text-[11px] font-normal text-subtle">
                            позначив {check.ticked.by} {dateOf(check.ticked.at)}
                          </span>
                        )}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </section>
  );
}
