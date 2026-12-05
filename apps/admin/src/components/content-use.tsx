import type { AnalyticsContentUse, MarkCounts } from '@slovo/contracts/admin-api';

import { CONTENT_KINDS } from './content-editor/kinds';
import { BarList } from './bar-list';

const GRID = 'grid grid-cols-12 gap-[18px] max-[760px]:gap-3.5';
const THIRD = 'col-span-12 min-[760px]:col-span-6 min-[1100px]:col-span-4';

/** Each Entry kind by the name the content editor gives it. */
const ENTRY_KIND_NAMES = new Map<string, string>(
  CONTENT_KINDS.map(({ kind, name }) => [kind, name]),
);

/** Each Share Card kind (ADR 0068) by its Ukrainian name. */
const SHARE_CARD_NAMES: Readonly<Record<string, string>> = {
  entry: 'Картка слова',
  weeklyRecap: 'Мій тиждень',
  level: 'Рівень',
  badge: 'Відзнака',
  streak: 'Серія',
  dailyCrossword: 'Кросворд дня',
};

const LETTERS: Readonly<Record<Intl.LDMLPluralRule, string>> = {
  zero: 'літер',
  one: 'літера',
  two: 'літери',
  few: 'літери',
  many: 'літер',
  other: 'літери',
};
const plural = new Intl.PluralRules('uk-UA');

/** A query length the Ukrainian way: «1 літера», «3 літери», «12 літер». */
const lettersOf = (key: string) => `${key} ${LETTERS[plural.select(Number(key))]}`;

const entryKindOf = (key: string) => ENTRY_KIND_NAMES.get(key);

/** A card of Known against Unknown marks: one bar of all the marks per key, the split under it. */
function Marks({
  label,
  rows,
  keyLabel,
}: {
  readonly label: string;
  readonly rows: readonly MarkCounts[];
  readonly keyLabel: (key: string) => string | undefined;
}) {
  const marks = new Map(rows.map((row) => [row.key, row]));
  return (
    <BarList
      label={label}
      meta="позначки"
      className={THIRD}
      rows={rows.map(({ key, known, unknown }) => ({ key, count: known + unknown }))}
      keyLabel={keyLabel}
      detail={(key) => {
        const row = marks.get(key);
        if (row === undefined) return undefined;
        return `Знаю ${String(row.known)} · Не знаю ${String(row.unknown)} · ${String(row.knownPercent)} % знають`;
      }}
    />
  );
}

/**
 * How readers mark, use and share Entries over the period, from PostHog: a
 * card with no event in the period says «Немає даних».
 */
export function ContentUse({ use }: { readonly use: AnalyticsContentUse }) {
  return (
    <div className={GRID}>
      <Marks
        label="Знаю і Не знаю за рідкістю"
        rows={use.marksByRarity}
        keyLabel={(key) => (key === '' ? 'Без рідкості' : `Рідкість ${key}`)}
      />
      <Marks
        label="Знаю і Не знаю за категоріями"
        rows={use.marksByCategory}
        keyLabel={(key) => (key === '' ? 'Без категорії' : key)}
      />
      <Marks
        label="Знаю і Не знаю за видами записів"
        rows={use.marksByEntryKind}
        keyLabel={entryKindOf}
      />
      <BarList
        label="Вимова"
        meta="прослухали"
        className={THIRD}
        rows={use.pronunciations}
        keyLabel={entryKindOf}
      />
      <BarList
        label="Вимова за голосами"
        meta="прослухали"
        className={THIRD}
        rows={use.pronunciationsByNarratorVoice}
      />
      <BarList
        label="Історія слова"
        meta="відкрили"
        className={THIRD}
        rows={use.historyOpens}
        keyLabel={entryKindOf}
      />
      <BarList
        label="Додали в Улюблене"
        meta="за видами"
        className={THIRD}
        rows={use.favoritesAdded}
        keyLabel={entryKindOf}
      />
      <BarList
        label="Прибрали з Улюбленого"
        meta="за видами"
        className={THIRD}
        rows={use.favoritesRemoved}
        keyLabel={entryKindOf}
      />
      <BarList
        label="Поширені картки"
        meta="поділилися"
        className={THIRD}
        rows={use.shares}
        keyLabel={(key) => SHARE_CARD_NAMES[key]}
      />
      <BarList
        label="Пошук без результатів"
        meta="за довжиною запиту"
        className={THIRD}
        rows={use.searchesWithoutResult}
        keyLabel={lettersOf}
      />
    </div>
  );
}
