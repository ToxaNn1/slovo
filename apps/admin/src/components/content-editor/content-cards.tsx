import { useQueries, useQuery } from '@tanstack/react-query';

import { adminApi } from '../../api';
import { cssGradient, Donut, Gauge, type Gradient, Meter } from '../charts';
import { CONTENT_KINDS } from './kinds';
import { Loading, Skeleton, SkeletonBody } from '../ui/skeleton';

const CARD =
  'silk-card silk-rise flex flex-col gap-3 rounded-[32px] p-6 max-[760px]:rounded-[22px] max-[760px]:p-4';

const number = (value: number) => value.toLocaleString('uk-UA');

const PLURAL = new Intl.PluralRules('uk-UA');

/** «1 слово чекає», «3 слова чекають», «5 слів чекають» запису. */
function awaiting(count: number): string {
  const form = PLURAL.select(count);
  if (form === 'one') return `${number(count)} слово чекає запису`;
  return `${number(count)} ${form === 'few' ? 'слова' : 'слів'} чекають запису`;
}

/** The dots of the Category chips, in turn. */
const DOTS = ['#a78bfa', '#ff8a65', '#4fa8ff', '#14b8a6', '#ff5da2', '#fbbf24'];

/** The Level bars from the lowest Level up, each in its gradient. */
const LEVEL_GRADIENTS: readonly Gradient[] = ['sun', 'peach', 'violet', 'violet', 'sky', 'sky'];

/** Each kind's colour in «Записи за видами». */
const KIND_COLORS: Record<(typeof CONTENT_KINDS)[number]['kind'], string> = {
  word: '#9b6bff',
  idiom: '#ff7eb6',
  correction: '#e11d48',
  tip: '#ff9f5a',
  synonymRow: '#4fa8ff',
  curatedCollection: '#14b8a6',
  crosswordDay: '#cfc7e0',
};

/** Words, Idioms and Corrections are counted live by the content report; the rest by their list. */
const REPORTED = new Set(['word', 'idiom', 'correction']);

/**
 * The three cards over every tab of Контент: the Edition card, the records
 * per kind, and how much of the Words the Narrator Voices have recorded.
 */
export function ContentCards({ editionId }: { readonly editionId: string }) {
  const card = useQuery({
    queryKey: ['edition-card', editionId],
    queryFn: () => adminApi.editionCard({ editionId }),
  });
  const report = useQuery({
    queryKey: ['content', 'report', editionId],
    queryFn: () => adminApi.content.report({ editionId }),
  });
  const listed = useQueries({
    queries: CONTENT_KINDS.filter(({ kind }) => !REPORTED.has(kind)).map(({ kind }) => ({
      queryKey: ['content', 'records', editionId, kind, '', undefined, 1],
      queryFn: () => adminApi.content.records({ editionId, kind, page: 1 }),
    })),
  });

  const counted = report.data?.report;
  const totals = new Map<string, number>(
    CONTENT_KINDS.filter(({ kind }) => !REPORTED.has(kind)).flatMap(({ kind }, index) => {
      const total = listed[index]?.data?.total;
      return total === undefined ? [] : [[kind, total] as const];
    }),
  );
  if (counted !== undefined) {
    totals.set('word', counted.words);
    totals.set('idiom', counted.idioms);
    totals.set('correction', counted.corrections);
  }
  const kinds = CONTENT_KINDS.map(({ kind, name }) => ({
    kind,
    name,
    count: totals.get(kind),
    color: KIND_COLORS[kind],
  }));
  const all = kinds.reduce((sum, { count }) => sum + (count ?? 0), 0);

  const voices = card.data?.narratorVoices.length ?? 0;
  const missing = counted?.media.withoutRecording.reduce((sum, { words }) => sum + words, 0) ?? 0;
  const slots = (counted?.words ?? 0) * voices;
  const voiced = slots === 0 ? null : Math.round(100 * (1 - missing / slots));

  const categories = card.data?.categories ?? [];
  const levels = card.data?.levels.names ?? [];
  const wordsIn = new Map(
    (counted?.wordsPerCategory ?? []).map(({ categoryId, words }) => [categoryId, words]),
  );

  return (
    <section
      aria-label="Стан контенту"
      className="grid gap-[18px] [grid-template-columns:repeat(auto-fit,minmax(300px,1fr))] max-[760px]:grid-cols-1"
    >
      <section aria-label="Картка Edition" className={CARD}>
        {card.isPending ? (
          <Loading className="flex flex-col gap-4">
            <Skeleton className="h-7 w-40 rounded-full" />
            <SkeletonBody shape="text" rows={3} />
            <SkeletonBody shape="bars" />
          </Loading>
        ) : null}
        {card.data === undefined ? null : (
          <>
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-2xl font-bold tracking-[0.04em]">
                {card.data.displayName}
              </h2>
              <span className="rounded-full bg-primary-soft px-2.5 py-1 font-mono text-xs font-medium text-primary">
                {card.data.id} · {card.data.locale}
              </span>
            </div>
            <div className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between">
                <h3 className="text-[13px] font-semibold">Категорії</h3>
                <span className="font-mono text-[11px] text-subtle">{categories.length}</span>
              </div>
              <ul className="flex flex-wrap gap-1.5">
                {categories.map((category, index) => (
                  <li
                    key={category.id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-surface-line bg-row px-2.5 py-[5px] text-xs font-medium"
                  >
                    <span
                      aria-hidden
                      className="size-1.5 rounded-full"
                      style={{ background: DOTS[index % DOTS.length] }}
                    />
                    {category.displayName}
                    {counted === undefined ? null : (
                      <span className="font-mono text-[11px] text-subtle">
                        {number(wordsIn.get(category.id) ?? 0)}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between">
                <h3 className="text-[13px] font-semibold">Рівні</h3>
                <span className="font-mono text-[11px] text-subtle">{levels.length}</span>
              </div>
              <div
                aria-hidden
                className="grid items-end gap-1"
                style={{ gridTemplateColumns: `repeat(${String(levels.length)},minmax(0,1fr))` }}
              >
                {levels.map((name, index) => (
                  <div key={name} className="flex min-w-0 flex-col items-center gap-1">
                    <span
                      className="w-full rounded-[8px_8px_4px_4px]"
                      // The Levels rise from the lowest up; the bars show the order, not a count.
                      style={{
                        height: 12 + Math.round((36 * (index + 1)) / levels.length),
                        background: cssGradient(
                          LEVEL_GRADIENTS[index % LEVEL_GRADIENTS.length] ?? 'violet',
                          180,
                        ),
                      }}
                    />
                    <span className="font-mono text-[10px] text-subtle">{index + 1}</span>
                  </div>
                ))}
              </div>
              {/* The names go in a legend of their own: under a narrow bar a long one was cut. */}
              <ol className="flex flex-wrap gap-x-3 gap-y-1">
                {levels.map((name, index) => (
                  <li
                    key={name}
                    className="inline-flex items-baseline gap-1 text-[11px] font-medium text-muted-foreground"
                  >
                    <span className="font-mono text-[10px] text-subtle">{index + 1}</span>
                    {name}
                  </li>
                ))}
              </ol>
            </div>
          </>
        )}
      </section>

      <section aria-label="Записи за видами" className={CARD}>
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-display text-base font-semibold">Записи за видами</h2>
          <span className="font-mono text-[11px] text-subtle">{number(all)} записів</span>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <Donut
            size={120}
            slices={kinds.flatMap(({ name, count, color }) =>
              count === undefined || count === 0 ? [] : [{ name, value: count, color }],
            )}
          >
            <span className="font-display text-lg font-bold">{number(all)}</span>
          </Donut>
          <ul className="flex min-w-0 flex-[1_1_150px] flex-col gap-[7px]">
            {kinds.map(({ kind, name, count, color }) => (
              <li key={kind} className="flex min-w-0 justify-between gap-2 text-xs font-medium">
                <span className="flex min-w-0 items-center gap-[7px] truncate">
                  <span
                    aria-hidden
                    className="size-[9px] flex-none rounded-[3px]"
                    style={{ background: color }}
                  />
                  {name}
                </span>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {count === undefined ? (
                    <Skeleton className="inline-block h-3 w-8" />
                  ) : (
                    number(count)
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section
        aria-label="Озвучка слів"
        className="silk-deep silk-rise flex flex-col gap-3 rounded-[32px] p-6 max-[760px]:rounded-[22px] max-[760px]:p-4"
      >
        <h2 className="font-display text-base font-semibold">Озвучка слів</h2>
        <div className="relative grid h-[150px] place-items-center">
          <Gauge percent={voiced ?? 0} size={200} />
          <span className="absolute bottom-1 font-display text-[30px] leading-none font-bold">
            {voiced === null ? '—' : `${String(voiced)}%`}
          </span>
        </div>
        <span className="text-center text-xs text-[#e4deff]">
          {voices === 0
            ? 'Голосів немає'
            : counted === undefined || counted.media.awaitingRecording === 0
              ? `в усіх ${String(voices)} голосах`
              : `в усіх ${String(voices)} голосах · ${awaiting(counted.media.awaitingRecording)}`}
        </span>
        <Meter percent={voiced ?? 0} gradient="sun" className="h-2.5 bg-white/20" />
      </section>
    </section>
  );
}
