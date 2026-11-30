import type { AnalyticsCount } from '@slovo/contracts/admin-api';

import { Columns, cssGradient, Donut, GRADIENTS, SilkArea, type Gradient } from './charts';

/** A day `YYYY-MM-DD` as `DD.MM`. */
export const shortDay = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}`;

const None = () => (
  <p data-empty className="text-[13px] text-subtle">
    Немає даних
  </p>
);

/** The counts of a chart as text, for screen readers: the chart itself is a picture. */
function Readout({ rows }: { readonly rows: readonly AnalyticsCount[] }) {
  return (
    <ul className="sr-only">
      {rows.map(({ key, count }) => (
        <li key={key}>
          <span>{shortDay(key)}</span> <span>{count}</span>
        </li>
      ))}
    </ul>
  );
}

/** Counts by day as a smooth gradient area, the days below it. */
export function DayArea({
  rows,
  gradient,
  height = 170,
}: {
  readonly rows: readonly AnalyticsCount[];
  readonly gradient: Gradient;
  readonly height?: number;
}) {
  if (rows.length === 0) return <None />;
  return (
    <>
      <div aria-hidden>
        <SilkArea
          rows={rows.map(({ key, count }) => ({ label: shortDay(key), value: count }))}
          series={[{ key: 'value', name: 'value', gradient }]}
          height={height}
          tooltip={(label, values) => `${label}: ${String(values['value'] ?? 0)}`}
        />
      </div>
      <Readout rows={rows} />
    </>
  );
}

/** Counts by day as rounded columns, today's in peach. */
export function DayColumns({ rows }: { readonly rows: readonly AnalyticsCount[] }) {
  if (rows.length === 0) return <None />;
  return (
    <>
      <div aria-hidden>
        <Columns
          columns={rows.map(({ key, count }, index) => ({
            label: shortDay(key),
            value: count,
            ...(index === rows.length - 1 ? { accent: 'peach' as const } : {}),
          }))}
          height={200}
          labels
        />
      </div>
      <Readout rows={rows} />
    </>
  );
}

const PALETTE: readonly Gradient[] = ['violet', 'mint', 'sky', 'sun', 'peach', 'rose'];

/** Shares as a donut, each key named beside it with its count. */
export function DonutLegend({
  rows,
  palette = PALETTE,
}: {
  readonly rows: readonly AnalyticsCount[];
  readonly palette?: readonly Gradient[];
}) {
  if (rows.length === 0) return <None />;
  const gradientOf = (index: number): Gradient => palette[index % palette.length] ?? 'violet';
  return (
    <div className="grid grid-cols-[130px_minmax(0,1fr)] items-center gap-[18px]">
      <div aria-hidden>
        <Donut
          size={130}
          slices={rows.map(({ key, count }, index) => ({
            name: key,
            value: count,
            color: GRADIENTS[gradientOf(index)][1],
          }))}
        />
      </div>
      <ul className="flex min-w-0 flex-col gap-2.5">
        {rows.map(({ key, count }, index) => (
          <li key={key} className="flex justify-between gap-2.5 text-[13px] font-medium">
            <span className="flex min-w-0 items-center gap-2">
              <span
                aria-hidden
                className="size-2.5 flex-none rounded-[4px]"
                style={{ background: cssGradient(gradientOf(index)) }}
              />
              <span className="truncate">{key}</span>
            </span>
            <span className="font-mono text-xs text-muted-foreground tabular-nums">{count}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A hatched field saying there is nothing to show, where a chart would stand. */
export function HatchedNone({ height = 170 }: { readonly height?: number }) {
  return (
    <p
      className="m-0 grid place-items-center rounded-[20px] text-sm font-medium text-subtle"
      style={{
        height,
        background:
          'repeating-linear-gradient(45deg,var(--grid-line) 0 10px,transparent 10px 20px)',
      }}
    >
      Немає даних
    </p>
  );
}
