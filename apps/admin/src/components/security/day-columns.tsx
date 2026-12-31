import type { AdminApiOutputs } from '@slovo/contracts/admin-api';

import { Columns } from '../charts';

export type DayCount = AdminApiOutputs['listAccounts']['signupsPerDay'][number];

export const dayMonth = (date: string) => `${date.slice(8, 10)}.${date.slice(5, 7)}`;

/** A chart's name read aloud: its title, then each day and its count. */
export const daysLabel = (title: string, days: readonly DayCount[]) =>
  `${title}: ${days.map(({ date, count }) => `${dayMonth(date)} — ${String(count)}`).join(', ')}`;

/** A count a day as columns; `accent` picks the days drawn warm. */
export function DayColumns({
  title,
  days,
  height,
  labels = false,
  accent,
}: {
  title: string;
  days: readonly DayCount[];
  height: number;
  labels?: boolean;
  accent: (day: DayCount, index: number) => boolean;
}) {
  return (
    <div role="img" aria-label={daysLabel(title, days)}>
      <Columns
        height={height}
        values={false}
        labels={labels}
        columns={days.map((day, index) => ({
          label: dayMonth(day.date),
          value: day.count,
          ...(accent(day, index) ? { accent: 'peach' as const } : {}),
        }))}
      />
    </div>
  );
}

export const total = (days: readonly DayCount[]) => days.reduce((sum, { count }) => sum + count, 0);
