import { COUNTER_LIMITS, type CounterLimit, type SignInLimit } from '@slovo/contracts/admin-api';
import { useQuery } from '@tanstack/react-query';
import { useSearch } from '@tanstack/react-router';

import { adminApi } from '../../api';
import { DEFAULT_PERIOD, PERIOD_LABELS } from '../../filters';
import { Block, cellClass, RowsLoading } from './block';
import { DayColumns, total } from './day-columns';

/**
 * Each sign-in limit of the public API by its name in Безпека. «IP‑адреси»
 * keeps a non-breaking hyphen, so a narrow row never wraps it at the hyphen.
 */
const SIGN_IN_LIMIT_LABELS: Readonly<Record<SignInLimit, string>> = {
  codeRequestsPerIp: 'Запити коду з однієї IP‑адреси',
  codesPerEmail: 'Коди на одну пошту за годину',
  codesPerEmailPerDay: 'Коди на одну пошту за день',
  codeChecksPerIp: 'Перевірки коду з однієї IP‑адреси',
  codeChecksPerEmailPerDay: 'Перевірки коду однієї пошти за день',
  googleSignInsPerIp: 'Входи через Google з однієї IP‑адреси',
  appleSignInsPerIp: 'Входи через Apple з однієї IP‑адреси',
};

/** Each other limit of the public API whose refusals Безпека counts, by its name. */
const COUNTER_LIMIT_LABELS: Readonly<Record<CounterLimit, string>> = {
  searchNotFoundPerIp: 'Ненайдені слова пошуку з однієї IP‑адреси',
};

/** The Sign-in codes sent by day and the refusals of each sign-in limit over the period: totals only. */
export function SignInCounts() {
  const search = useSearch({ from: '__root__' });
  const period = search.period ?? DEFAULT_PERIOD;
  const counts = useQuery({
    queryKey: ['signInCounts', period],
    queryFn: () => adminApi.signInCounts({ period }),
    retry: false,
  });
  const refusals =
    counts.data === undefined
      ? undefined
      : [
          ...counts.data.refusals.map(({ limit, perDay }) => ({
            limit,
            label: SIGN_IN_LIMIT_LABELS[limit],
            count: total(perDay),
          })),
          ...COUNTER_LIMITS.map((limit) => ({
            limit,
            label: COUNTER_LIMIT_LABELS[limit],
            count: total(counts.data.counterRefusals[limit]),
          })),
        ];
  const empty =
    counts.data !== undefined &&
    total(counts.data.codesSent) === 0 &&
    (refusals ?? []).every(({ count }) => count === 0);
  return (
    <Block title="Входи й відмови" note={PERIOD_LABELS[period]} failed={counts.isError}>
      {counts.isPending ? <RowsLoading /> : null}
      {empty ? <p className="text-sm text-muted-foreground">Немає даних</p> : null}
      {counts.data === undefined || empty ? null : (
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-4 max-[1000px]:grid-cols-1">
          <DayColumns
            title="Надіслані коди входу"
            days={counts.data.codesSent}
            height={120}
            labels={counts.data.codesSent.length <= 14}
            accent={(_, index) => index === counts.data.codesSent.length - 1}
          />
          <table className="w-full border-separate border-spacing-y-1.5 text-left text-[13px]">
            <caption className="text-left text-xs text-subtle">Відмови за лімітами</caption>
            <tbody>
              {refusals?.map(({ limit, label, count }) => (
                <tr key={limit}>
                  <td className={cellClass}>{label}</td>
                  <td className={`${cellClass} text-right font-mono`}>{count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Block>
  );
}
