import type { AdminApiOutputs, AlertThresholdKey } from '@slovo/contracts/admin-api';
import { useQuery } from '@tanstack/react-query';
import { type SubmitEvent, useState } from 'react';

import { THRESHOLD_LABELS } from '../../action-texts';
import { adminApi } from '../../api';
import { useAdminWrite } from '../admin-write';
import { type Gradient, HalfGauge } from '../charts';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Skeleton } from '../ui/skeleton';
import type { Confirm } from './security-write';

type AlertThreshold = AdminApiOutputs['alertThresholds']['thresholds'][number];

const number = (value: number) => value.toLocaleString('uk-UA', { maximumFractionDigits: 2 });

export function AlertThresholds({ confirm }: { confirm: Confirm }) {
  const thresholds = useQuery({
    queryKey: ['alert-thresholds'],
    queryFn: () => adminApi.alertThresholds(),
    retry: false,
  });
  const change = useAdminWrite(adminApi.setAlertThreshold);
  return (
    <section aria-label="Пороги сповіщень" className="flex flex-col gap-3.5">
      <h2 className="mt-2 font-display text-[22px] font-bold">Пороги сповіщень</h2>
      {thresholds.isError ? (
        <p role="alert" className="text-sm text-destructive">
          Не вдалося завантажити.
        </p>
      ) : null}
      <ul className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
        {thresholds.isPending
          ? [0, 1, 2, 3].map((index) => (
              <li
                key={index}
                aria-hidden
                className="silk-card flex flex-col gap-3 rounded-[22px] p-4"
              >
                <Skeleton className="h-3.5 w-3/5" />
                <Skeleton className="h-[42px] w-full rounded-[14px]" />
              </li>
            ))
          : null}
        {(thresholds.data?.thresholds ?? []).map((threshold) => (
          // Keyed by value too: a changed threshold starts its field afresh.
          <li key={`${threshold.key}-${String(threshold.value)}`} className="flex">
            <ThresholdForm threshold={threshold} confirm={confirm} change={change.mutateAsync} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** How full each threshold's gauge is drawn: a share for percents, against twice its default otherwise. */
const GAUGES: Readonly<Record<AlertThresholdKey, { gradient: Gradient; percent: boolean }>> = {
  crashFree: { gradient: 'mint', percent: true },
  issueEvents: { gradient: 'sun', percent: false },
  apiErrors: { gradient: 'peach', percent: true },
  batchRecords: { gradient: 'violet', percent: false },
  activityDrop: { gradient: 'sky', percent: true },
};

function ThresholdForm({
  threshold,
  confirm,
  change,
}: {
  threshold: AlertThreshold;
  confirm: Confirm;
  change: (input: { key: AlertThresholdKey; value: number; reason: string }) => Promise<unknown>;
}) {
  const label = THRESHOLD_LABELS[threshold.key];
  const [draft, setDraft] = useState(String(threshold.value));
  const value = Number(draft.replace(',', '.'));
  const valid = draft.trim() !== '' && Number.isFinite(value) && value >= 0 && value <= 100_000;

  function onChange(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || value === threshold.value) return;
    confirm({
      title: `Змінити поріг «${label}» з ${number(threshold.value)} на ${number(value)}?`,
      confirm: 'Змінити поріг',
      run: (reason) => change({ key: threshold.key, value, reason }),
    });
  }

  const gauge = GAUGES[threshold.key];
  const shown = valid ? value : threshold.value;
  const fill = gauge.percent ? shown : (shown / (threshold.default * 2)) * 100;
  const field = `threshold-${threshold.key}`;
  return (
    <form
      aria-label={`Поріг: ${label}`}
      onSubmit={onChange}
      className="silk-card silk-rise flex flex-1 flex-col gap-3 rounded-[28px] p-5 text-sm max-[760px]:rounded-[22px] max-[760px]:p-4"
    >
      <label htmlFor={field} className="min-h-10 font-semibold">
        {label}
      </label>
      <HalfGauge percent={fill} gradient={gauge.gradient}>
        {number(shown)}
      </HalfGauge>
      <div className="flex gap-2">
        <Input
          id={field}
          inputMode="decimal"
          className="h-11 min-w-0 w-full font-mono"
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
          }}
        />
        <Button
          type="submit"
          variant="secondary"
          className="h-11 flex-none"
          disabled={!valid || value === threshold.value}
        >
          Змінити поріг
        </Button>
      </div>
      <span className="text-xs text-subtle">Типово {number(threshold.default)}</span>
    </form>
  );
}
