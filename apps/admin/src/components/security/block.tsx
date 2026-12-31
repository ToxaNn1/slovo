import type { ReactNode } from 'react';

import { Skeleton } from '../ui/skeleton';

export const inputClass = 'silk-field h-11 min-w-0';

/** A row of a list inside a card of the design «Шовк». */
export const rowClass =
  'flex flex-wrap items-center gap-3 rounded-[16px] bg-row px-4 py-3 text-[13px]';

/** Rows of a list while it loads: silk placeholders of a row's height. */
export function RowsLoading({ rows = 3 }: { readonly rows?: number }) {
  return Array.from({ length: rows }, (_, index) => (
    <li key={index} aria-hidden className={rowClass}>
      <Skeleton className="size-8 flex-none rounded-full" />
      <Skeleton className="h-3.5 w-2/5" />
      <Skeleton className="ml-auto h-3 w-16" />
    </li>
  ));
}

export const headClass = 'px-3 py-[9px] font-normal';

export const cellClass = 'bg-row px-3 py-3 first:rounded-l-[14px] last:rounded-r-[14px]';

/** A block of Безпека; `failed` says its read did not load rather than leave it empty. */
export function Block({
  title,
  note,
  failed = false,
  className = '',
  children,
}: {
  title: string;
  /** The small mono line beside the title. */
  note?: string;
  failed?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className={`silk-card silk-rise flex min-w-0 flex-col gap-3.5 rounded-[28px] p-[22px] max-[760px]:rounded-[22px] max-[760px]:p-4 ${className}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-base font-semibold">{title}</h2>
        {note === undefined ? null : (
          <span className="font-mono text-[11px] text-subtle">{note}</span>
        )}
      </div>
      {failed ? (
        <p role="alert" className="text-sm text-destructive">
          Не вдалося завантажити.
        </p>
      ) : null}
      {children}
    </section>
  );
}
