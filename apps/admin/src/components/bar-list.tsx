import type { AnalyticsCount } from '@slovo/contracts/admin-api';
import type { ReactNode } from 'react';

/**
 * A chart of counts as horizontal bars, one row per key, the longest bar the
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
}: {
  readonly label: string;
  readonly rows: readonly AnalyticsCount[];
  readonly keyLabel?: (key: string) => string | undefined;
  /** One muted line under a row's bar, e.g. the rest of a Game Mode's numbers. */
  readonly detail?: (key: string) => ReactNode;
  readonly note?: ReactNode;
}) {
  const largest = Math.max(1, ...rows.map(({ count }) => count));
  return (
    <figure
      aria-label={label}
      className="flex flex-col gap-3 rounded-2xl bg-surface px-[18px] py-4 shadow-panel"
    >
      <figcaption className="font-display text-[13px] font-medium">{label}</figcaption>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Немає даних</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {rows.map(({ key, count }) => {
            const line = detail?.(key);
            const name = keyLabel(key);
            return (
              <li
                key={key}
                className="grid grid-cols-[6rem_1fr_3.5rem] items-center gap-x-3 gap-y-1 text-sm"
              >
                {name === undefined ? (
                  <span className="truncate font-mono text-xs text-muted-foreground">{key}</span>
                ) : (
                  <span className="truncate">{name}</span>
                )}
                <span className="h-2.5 rounded-full bg-sunk">
                  <span
                    className="block h-2.5 rounded-full bg-primary"
                    style={{ width: `${String((count / largest) * 100)}%` }}
                  />
                </span>
                <span className="text-right font-mono text-xs font-semibold tabular-nums">
                  {count}
                </span>
                {line !== undefined && line !== null && (
                  <span className="col-span-3 text-xs text-muted-foreground">{line}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {note !== undefined && <p className="mt-auto text-sm text-muted-foreground">{note}</p>}
    </figure>
  );
}
