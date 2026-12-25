import type { ReaderCounts as Counts } from '@slovo/contracts/admin-api';
import type { ReactNode } from 'react';
import { ReadersOffNote } from './readers-off-note';

const number = (value: number) => value.toLocaleString('uk-UA');

/** One count of readers: its name, the number, and one line saying what it counts. */
function Count({
  label,
  explanation,
  children,
}: {
  readonly label: string;
  readonly explanation: string;
  readonly children: ReactNode;
}) {
  return (
    <li className="flex flex-col gap-2 rounded-[22px] bg-row p-4">
      <span className="text-[13px] font-medium text-label">{label}</span>
      {children}
      <span className="text-xs leading-[1.45] text-subtle">{explanation}</span>
    </li>
  );
}

const Figure = ({ children }: { readonly children: ReactNode }) => (
  <span className="font-display text-[34px] leading-none font-bold tabular-nums">{children}</span>
);

/**
 * How many people read SLOVO (ADR 0163): the registered readers of every
 * Edition, the unregistered ones at least, the active ones on each platform,
 * the switch-offs of statistics, and the Accounts with Sync records in the
 * filtered Editions.
 */
export function ReaderCounts({ counts }: { readonly counts: Counts }) {
  return (
    <div className="silk-card silk-rise flex flex-col gap-4 rounded-[32px] p-6 max-[760px]:rounded-[22px] max-[760px]:p-4">
      <h2 className="font-display text-lg font-semibold">Читачі</h2>
      <ReadersOffNote />
      <ul
        aria-label="Читачі"
        className="grid grid-cols-[repeat(auto-fit,minmax(230px,1fr))] gap-3.5"
      >
        <Count
          label="Зареєстровані"
          explanation="Читачі з SLOVO ID. Фільтр видання на це число не діє: тут усі SLOVO ID."
        >
          <Figure>{number(counts.registered)}</Figure>
        </Count>
        <Count
          label="Без реєстрації"
          explanation="Активні вчора, за повний день за Києвом, у PostHog мінус зареєстровані. Оцінка знизу: PostHog бачить лише тих, хто ділиться статистикою."
        >
          {counts.unregisteredAtLeast === null ? (
            <span role="status" className="font-medium text-destructive">
              PostHog недоступний
            </span>
          ) : (
            <Figure>≥ {number(counts.unregisteredAtLeast)}</Figure>
          )}
        </Count>
        <Count
          label="iOS і Android"
          explanation="Активні вчора, за повний день за Києвом, у PostHog на кожній платформі. Фільтр «Платформа» на це число не діє: тут обидві."
        >
          {counts.activeByPlatform === null ? (
            <span role="status" className="font-medium text-destructive">
              PostHog недоступний
            </span>
          ) : (
            <span className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <span className="flex items-baseline gap-1.5">
                <Figure>{number(counts.activeByPlatform.ios)}</Figure>
                <span className="text-[13px] font-medium text-label">iOS</span>
              </span>
              <span className="flex items-baseline gap-1.5">
                <Figure>{number(counts.activeByPlatform.android)}</Figure>
                <span className="text-[13px] font-medium text-label">Android</span>
              </span>
            </span>
          )}
        </Count>
        <Count
          label="Вимкнули статистику"
          explanation="Скільки разів «Ділитися анонімною статистикою» вимкнули за період. Кожне вимкнення окремо, а не скільки читачів мають її вимкненою зараз."
        >
          <Figure>{number(counts.statisticsOff)}</Figure>
        </Count>
        <Count
          label="Із синхронізацією"
          explanation="SLOVO ID із записами синхронізації у вибраних виданнях: це число йде за фільтром видання."
        >
          <Figure>{number(counts.syncing)}</Figure>
        </Count>
      </ul>
    </div>
  );
}
