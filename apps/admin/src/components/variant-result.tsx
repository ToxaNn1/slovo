import type { AnalyticsPlatform, AnalyticsReaders } from '@slovo/contracts/admin-api';
import { useQuery } from '@tanstack/react-query';

import { adminApi } from '../api';
import { formatReadTime } from '../format';
import { Columns, type Gradient } from './charts';
import { Panel } from './panel';
import { NoData } from './no-data';
import { Loading, SkeletonBody } from './ui/skeleton';

/** The accents of the Variants after the first, which keeps the violet. */
const ACCENTS: readonly Gradient[] = ['sky', 'peach', 'mint', 'sun'];

/** The people active in each Variant of an A/B Feature Switch, from PostHog. */
export function VariantResult({
  editionId,
  readers,
  platform,
  feature,
}: {
  readonly editionId: string;
  readonly readers: AnalyticsReaders;
  readonly platform: AnalyticsPlatform;
  readonly feature: string;
}) {
  const input = {
    editionId,
    feature,
    ...(readers === 'all' ? {} : { readers }),
    ...(platform === 'all' ? {} : { platform }),
  };
  const result = useQuery({
    queryKey: ['variantResults', input],
    queryFn: () => adminApi.variantResults(input),
    retry: false,
  });
  if (result.isError) return <p className="text-sm text-destructive">PostHog недоступний</p>;
  const variants = result.data?.variants ?? [];
  const read =
    result.data === undefined ? '' : ` Останні дані за ${formatReadTime(result.data.fetchedAt)}.`;
  return (
    <Panel
      label={`Варіанти ${feature}`}
      meta="люди"
      note={`За весь час, фільтр періоду не діє.${read}`}
    >
      {result.isPending ? (
        <Loading>
          <SkeletonBody shape="bars" />
        </Loading>
      ) : variants.length === 0 ? (
        <NoData />
      ) : (
        <>
          <div aria-hidden>
            <Columns
              columns={variants.map(({ key, count }, index) => {
                const accent = index === 0 ? undefined : ACCENTS[(index - 1) % ACCENTS.length];
                return { label: key, value: count, ...(accent === undefined ? {} : { accent }) };
              })}
              height={160}
              labels
            />
          </div>
          <ul className="sr-only">
            {variants.map(({ key, count }) => (
              <li key={key}>
                <span>{key}</span> <span>{count}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}
