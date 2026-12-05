import type { AnalyticsCount } from '@slovo/contracts/admin-api';
import type { ReactNode } from 'react';

import { ChartTip, cssGradient, type Gradient } from './charts';
import { Panel, type PanelTone } from './panel';
import { NoData } from './no-data';

/**
 * A chart of counts as gradient bars, one row per key, the longest bar the
 * largest count; with no row, «Немає даних». A row shows `keyLabel` of its
 * key, or the key itself, muted, when that names none. The figure is named
 * by `label`; a `note` closes it, inside the card.
 */
export function BarList({
  label,
  rows,
  keyLabel = (key) => key,
  detail,
  note,
  meta,
  gradient = 'spectrum',
  mono = false,
  tone = 'card',
  className = '',
}: {
  readonly label: string;
  readonly rows: readonly AnalyticsCount[];
  readonly keyLabel?: (key: string) => string | undefined;
  /** One muted line under a row's bar, e.g. the rest of a Game Mode's numbers. */
  readonly detail?: (key: string) => ReactNode;
  readonly note?: ReactNode;
  readonly meta?: string;
  readonly gradient?: Gradient;
  /** Keys set in code type, e.g. the paths of pages. */
  readonly mono?: boolean;
  readonly tone?: PanelTone;
  readonly className?: string;
}) {
  return (
    <Panel label={label} meta={meta} note={note} tone={tone} className={className}>
      <Bars rows={rows} keyLabel={keyLabel} detail={detail} gradient={gradient} mono={mono} />
    </Panel>
  );
}

/** The bars of a BarList alone, for a card of its own; with no row, «Немає даних». */
export function Bars({
  rows,
  keyLabel = (key) => key,
  detail,
  gradient = 'spectrum',
  mono = false,
}: {
  readonly rows: readonly AnalyticsCount[];
  readonly keyLabel?: (key: string) => string | undefined;
  readonly detail?: ((key: string) => ReactNode) | undefined;
  readonly gradient?: Gradient;
  readonly mono?: boolean;
}) {
  const largest = Math.max(1, ...rows.map(({ count }) => count));
  if (rows.length === 0) return <NoData />;
  return (
    <ul className="flex flex-col gap-3">
      {rows.map(({ key, count }) => {
        const line = detail?.(key);
        const name = keyLabel(key);
        return (
          <li key={key} className="flex flex-col gap-1.5">
            <span className="flex justify-between gap-2.5 text-[13px] font-medium">
              {name === undefined ? (
                <span className="truncate font-mono text-xs text-muted-foreground">{key}</span>
              ) : (
                <span className={`truncate ${mono ? 'font-mono text-subtle' : ''}`}>{name}</span>
              )}
              <span className="flex-none font-mono text-xs text-muted-foreground tabular-nums">
                {count}
              </span>
            </span>
            <ChartTip head={name ?? key} lines={[count.toLocaleString('uk-UA')]}>
              <span aria-hidden className="block h-2 overflow-hidden rounded-full bg-grid-line">
                <span
                  className="usage-fill block h-full rounded-full"
                  style={{
                    width: `${String(Math.max(2, (count / largest) * 100))}%`,
                    background: cssGradient(gradient),
                  }}
                />
              </span>
            </ChartTip>
            {line !== undefined && line !== null && (
              <span className="text-[11px] text-subtle">{line}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
