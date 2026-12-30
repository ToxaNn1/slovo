import type { AdminApiOutputs } from '@slovo/contracts/admin-api';
import type { ReactNode } from 'react';

import { countText } from '../count';
import { cssGradient, type Gradient } from './charts';
import { NoData } from './no-data';
import { Panel } from './panel';
import { ReadersOffNote } from './readers-off-note';

type Content = AdminApiOutputs['analyticsContent'];

/** One numbered row of a list: its place, its text and what is counted of it. */
interface Row {
  readonly entryId: string;
  readonly text: string;
  /** What is counted: a number at the row's end. */
  readonly count?: string;
  /** A longer line, under the text so it never pushes the text out. */
  readonly detail?: string;
}

/** A card of Entries, numbered, the most first; «Немає даних» when none is counted. */
export function EntryList({
  label,
  rows,
  gradient,
}: {
  readonly label: string;
  readonly rows: readonly Row[];
  readonly gradient: Gradient;
}) {
  return (
    <Panel label={label} meta="за період">
      {rows.length === 0 ? (
        <NoData />
      ) : (
        <ol aria-label={label} className="flex flex-col gap-3">
          {rows.map(({ entryId, text, count, detail }, at) => (
            <li
              key={entryId}
              className="grid grid-cols-[26px_minmax(0,1fr)_auto] items-center gap-2.5"
            >
              <span
                className="grid size-[26px] place-items-center rounded-[9px] font-mono text-[11px] font-semibold text-white"
                style={{ background: cssGradient(gradient, 135) }}
              >
                {at + 1}
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-medium">{text}</span>
                {detail === undefined ? null : (
                  <span className="text-[11px] text-subtle">{detail}</span>
                )}
              </span>
              <span className="font-mono text-xs font-medium text-muted-foreground tabular-nums">
                {count}
              </span>
            </li>
          ))}
        </ol>
      )}
      <ReadersOffNote className="mt-3" />
    </Panel>
  );
}

/**
 * How readers use the Entries over the period: the most seen, listened to
 * and shared, of any kind, and the Words hardest in Games. Anonymous totals
 * per Entry, never shown in the app.
 */
export function EntryUse({
  content,
  lead,
  children,
}: {
  readonly content: Content;
  /** A card before the lists, in their grid. */
  readonly lead?: ReactNode;
  /** Cards after the lists, in their grid. */
  readonly children?: ReactNode;
}) {
  const counted = (entries: Content['entries']['seen']): readonly Row[] =>
    entries.map(({ entryId, label, count }) => ({ entryId, text: label, count: String(count) }));
  const hardest = content.hardest.map(({ entryId, lemma, right, wrong, rightPercent }) => ({
    entryId,
    text: lemma,
    detail: `${String(rightPercent)} % правильних · ${countText(right + wrong, { one: 'відповідь', few: 'відповіді', many: 'відповідей' })}`,
  }));
  return (
    <section
      aria-label="Що читають"
      className="grid grid-cols-[repeat(auto-fit,minmax(min(280px,100%),1fr))] gap-[18px]"
    >
      {lead}
      <EntryList
        label="Найчастіше переглядали"
        rows={counted(content.entries.seen)}
        gradient="mint"
      />
      <EntryList
        label="Найчастіше слухали"
        rows={counted(content.entries.listened)}
        gradient="violet"
      />
      <EntryList
        label="Найчастіше ділилися"
        rows={counted(content.entries.shared)}
        gradient="peach"
      />
      <EntryList label="Найважчі слова в іграх" rows={hardest} gradient="peach" />
      {children}
    </section>
  );
}
