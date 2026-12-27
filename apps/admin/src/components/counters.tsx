import type { AdminApiOutputs } from '@slovo/contracts/admin-api';

import { countText } from '../count';
import { cssGradient, Donut, GRADIENTS, Stack, type Gradient } from './charts';
import { NoData } from './no-data';
import { Panel } from './panel';
import { ReadersOffNote } from './readers-off-note';

type Counters = AdminApiOutputs['analyticsContent'];
type Answer = AdminApiOutputs['analyticsOnboarding']['answers'][number];
type TopWord = Counters['top']['known'][number];
type EditionCard = AdminApiOutputs['editionCard'];

/** The counted questions in the order the onboarding asks them, each as the reader saw it. */
const QUESTIONS: readonly { readonly id: string; readonly label: string }[] = [
  { id: 'level', label: '«Як добре ти знаєш мову?»' },
  { id: 'why', label: '«Навіщо тобі рідкісні слова?»' },
  { id: 'source', label: '«Звідки ви дізналися про SLOVO?»' },
  { id: 'dailyGoal', label: '«Скільки слів на день?»' },
  { id: 'notificationTime', label: '«Коли нагадати?»' },
  { id: 'who', label: '«Хто ви?» (старі версії застосунку)' },
];

const BUCKETS = { morning: 'Зранку', midday: 'Вдень', evening: 'Увечері' } as const;

const percent = (part: number, whole: number) =>
  whole === 0 ? 0 : Math.round((part / whole) * 100);

/** A count of times with its Ukrainian form: «1 раз», «3 рази», «5 разів». */
const times = (count: number) => countText(count, { one: 'раз', few: 'рази', many: 'разів' });

/** An answer as the reader picked it, from the Editions' own options; an id they no longer offer as it is. */
function answerLabel(cards: readonly EditionCard[], question: string, answer: string): string {
  // Both stores are counted under this one id: on Android it is Google Play.
  if (question === 'source' && answer === 'app-store') return 'Магазин застосунків';
  for (const card of cards) {
    if (question === 'level' || question === 'why' || question === 'source') {
      const option = card.questionnaire[question]?.find(({ id }) => id === answer);
      if (option !== undefined) return option.label;
    }
    if (
      question === 'notificationTime' &&
      (answer === 'morning' || answer === 'midday' || answer === 'evening')
    ) {
      return `${BUCKETS[answer]}, ${card.onboardingNotificationTimes[answer]}`;
    }
  }
  if (question === 'dailyGoal') {
    return answer === 'none' ? 'Без цілі (крок пропущено)' : `${answer} слів на день`;
  }
  if (question === 'notificationTime') {
    if (answer === 'none') return 'Без нагадувань';
    if (answer === 'other') return 'Інший час';
    if (answer === 'morning' || answer === 'midday' || answer === 'evening') return BUCKETS[answer];
  }
  return answer;
}

const PALETTE: readonly Gradient[] = ['violet', 'peach', 'sky', 'sun', 'mint'];
const gradientOf = (index: number): Gradient => PALETTE[index % PALETTE.length] ?? 'violet';

/** A row of counts: a label and the count with its share over a gradient bar of that share. */
function ShareRow({
  label,
  count,
  share,
  gradient,
}: {
  readonly label: string;
  readonly count: number;
  readonly share: number;
  readonly gradient: Gradient;
}) {
  return (
    <li className="flex flex-col gap-1.5">
      <span className="flex justify-between gap-2.5 text-[13px] font-medium">
        <span className="truncate">{label}</span>
        <span className="flex-none font-mono text-xs text-muted-foreground tabular-nums">
          {count}
          {` · ${String(share)} %`}
        </span>
      </span>
      <span aria-hidden className="h-1.5 overflow-hidden rounded-full bg-grid-line">
        <span
          className="usage-fill block h-full rounded-full"
          style={{ width: `${String(Math.max(2, share))}%`, background: cssGradient(gradient) }}
        />
      </span>
    </li>
  );
}

/** One mark of the legend: its swatch and name, the count and its share of the marks. */
function Mark({
  label,
  count,
  gradient,
  share,
}: {
  readonly label: string;
  readonly count: number;
  readonly gradient: Gradient;
  readonly share?: number;
}) {
  return (
    <li className="flex flex-col gap-0.5">
      <span className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        <span
          aria-hidden
          className="size-2.5 rounded-[4px]"
          style={{ background: cssGradient(gradient) }}
        />
        {label}
      </span>
      <span className="font-display text-[22px] font-bold tabular-nums">
        {count}
        {share !== undefined && (
          <span className="font-mono text-xs font-medium text-subtle">
            {` · ${String(share)} % позначок`}
          </span>
        )}
      </span>
    </li>
  );
}

/** The panel every counter card shares. */
const PANEL =
  'silk-card silk-rise m-0 flex min-w-0 flex-col gap-3 rounded-[28px] p-[22px] max-[760px]:rounded-[22px] max-[760px]:p-4';

/** The Words most counted for a mark, numbered, each with its readers; a line when there is none. */
function TopWords({
  label,
  words,
  none,
  gradient,
}: {
  readonly label: string;
  readonly words: readonly TopWord[];
  readonly none: string;
  readonly gradient: Gradient;
}) {
  return (
    <figure aria-label={label} className={PANEL}>
      <figcaption className="font-display text-[15px] font-semibold">{label}</figcaption>
      {words.length === 0 ? (
        <p className="text-[13px] text-subtle">{none}</p>
      ) : (
        <ol aria-label={label} className="flex flex-col gap-3">
          {words.map(({ entryId, lemma, count }, at) => (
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
              <span className="truncate text-sm font-medium">{lemma}</span>
              <span className="font-mono text-xs font-medium text-muted-foreground tabular-nums">
                {count}
              </span>
            </li>
          ))}
        </ol>
      )}
    </figure>
  );
}

/**
 * What the Counters and the answers say of the period: from which day they
 * are counted, when the period starts before it; nothing otherwise.
 */
function countingNote(countedFrom: string | null, from: string): string | undefined {
  if (countedFrom === null || countedFrom <= from) return undefined;
  return `Рахуємо з ${countedFrom.split('-').reverse().join('.')}, раніших днів немає.`;
}

/**
 * Community Counters as the Власник reads them: the marks readers set now and
 * the Favorites, with what each means, and the Words most counted for each.
 * All anonymous totals: no reader is named (ADR 0068).
 */
/** Whether the Community Counters hold anything for the period: none read as one empty card. */
export function countersCounted(counters: Counters): boolean {
  const { top } = counters;
  return (
    counters.known +
      counters.unknown +
      counters.saved +
      top.known.length +
      top.unknown.length +
      top.saved.length >
    0
  );
}

export function CommunityCounters({
  counters,
  from,
}: {
  readonly counters: Counters;
  /** The first day of the period. */
  readonly from: string;
}) {
  const marks = counters.known + counters.unknown;
  const note = countingNote(counters.countedFrom, from);
  if (!countersCounted(counters)) {
    return (
      <Panel label="Лічильники спільноти" meta="за період" note={note}>
        <NoData />
        <ReadersOffNote />
      </Panel>
    );
  }
  return (
    <section aria-label="Лічильники спільноти" className="flex flex-col gap-[18px]">
      <div className="silk-card silk-rise grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] items-center gap-6 rounded-[32px] p-6 max-[760px]:grid-cols-1 max-[760px]:rounded-[22px] max-[760px]:p-4">
        <div className="flex flex-col gap-2.5">
          <h2 className="font-display text-lg font-semibold">Лічильники спільноти</h2>
          <p className="text-[13px] leading-[1.55] text-muted-foreground">
            Анонімні підсумки з телефонів, де не вимкнено «Ділитися анонімною статистикою»: без
            облікових записів і без id читача. Знята позначка віднімається, тож це те, що стоїть
            зараз.
          </p>
          {note !== undefined && <p className="text-xs text-subtle">{note}</p>}
          <ReadersOffNote />
        </div>
        <div className="flex flex-col gap-3.5">
          <span className="text-sm font-semibold">Позначки читачів</span>
          <Stack
            parts={[
              { label: 'Знаю', value: counters.known, gradient: 'mint' },
              { label: 'Не знаю', value: counters.unknown, gradient: 'peach' },
              { label: 'Улюблене', value: counters.saved, gradient: 'violet' },
            ]}
          />
          <ul aria-label="Позначки читачів" className="flex flex-wrap gap-[22px]">
            <Mark
              label="Натиснули «Знаю»"
              count={counters.known}
              gradient="mint"
              share={percent(counters.known, marks)}
            />
            <Mark
              label="Натиснули «Не знаю»"
              count={counters.unknown}
              gradient="peach"
              share={percent(counters.unknown, marks)}
            />
            <Mark label="Додали в Улюблене" count={counters.saved} gradient="violet" />
          </ul>
          <p className="text-xs leading-normal text-subtle">
            Усього позначок: {marks}. «Знаю» і «Не знаю» читач ставить на картці; «Не знаю» повертає
            картку на повторення.
          </p>
        </div>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(280px,100%),1fr))] gap-[18px]">
        <TopWords
          label="Найчастіше «Не знаю»"
          words={counters.top.unknown}
          none="Ще ніхто не натиснув «Не знаю»"
          gradient="peach"
        />
        <TopWords
          label="Найчастіше «Знаю»"
          words={counters.top.known}
          none="Ще ніхто не натиснув «Знаю»"
          gradient="mint"
        />
        <TopWords
          label="Найчастіше в Улюбленому"
          words={counters.top.saved}
          none="Ще ніхто не додав слово в Улюблене"
          gradient="violet"
        />
      </div>
    </section>
  );
}

/**
 * The questionnaire answers counted, grouped by question as the reader saw
 * it, each with its share; «Немає даних» while none is counted. Anonymous
 * totals, named by the Editions' questionnaire options.
 */
export function QuestionnaireAnswers({
  answers,
  countedFrom,
  from,
  cards,
}: {
  readonly answers: readonly Answer[];
  /** The first day the answers were counted by day, or `null` before any was. */
  readonly countedFrom: string | null;
  /** The first day of the period. */
  readonly from: string;
  readonly cards: readonly EditionCard[];
}) {
  const note = countingNote(countedFrom, from);
  if (answers.length === 0) {
    return (
      // In the grid of the tab's cards, as wide as its siblings.
      <div className="grid grid-cols-12 gap-[18px] max-[760px]:gap-3.5">
        <Panel
          label="Відповіді анкети"
          meta="онбординг"
          note={note}
          className="col-span-12 min-[760px]:col-span-6 min-[1100px]:col-span-4"
        >
          <NoData />
          <ReadersOffNote />
        </Panel>
      </div>
    );
  }
  return (
    <section aria-label="Відповіді анкети" className="flex flex-col gap-3.5">
      <div className="flex flex-col gap-1">
        <h2 className="font-display text-lg font-semibold">Відповіді анкети</h2>
        {note !== undefined && <p className="text-xs text-subtle">{note}</p>}
        <ReadersOffNote />
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(420px,100%),1fr))] gap-[18px]">
        {questionsOf(answers).map(({ id, label, answers }) => {
          const total = answers.reduce((sum, { count }) => sum + count, 0);
          return (
            <figure
              key={id}
              aria-label={label}
              className="silk-card silk-rise m-0 grid min-w-0 grid-cols-[120px_minmax(0,1fr)] items-center gap-[18px] rounded-[28px] p-[22px] max-[760px]:grid-cols-1 max-[760px]:rounded-[22px] max-[760px]:p-4"
            >
              <div aria-hidden>
                <Donut
                  size={120}
                  slices={answers.map(({ answer, count }, index) => ({
                    name: answer,
                    value: count,
                    color: GRADIENTS[gradientOf(index)][1],
                  }))}
                >
                  <span className="font-display text-lg leading-tight font-bold">{total}</span>
                </Donut>
              </div>
              <div className="flex min-w-0 flex-col gap-2.5">
                <h3 className="font-display text-[15px] font-semibold">{label}</h3>
                {answers.length === 0 && <NoData />}
                <ul className="flex flex-col gap-2">
                  {answers.map(({ answer, count }, index) => (
                    <ShareRow
                      key={answer}
                      label={answerLabel(cards, id, answer)}
                      count={count}
                      share={percent(count, total)}
                      gradient={gradientOf(index)}
                    />
                  ))}
                </ul>
                {total > 0 && <p className="text-[11px] text-subtle">Відповіли {times(total)}</p>}
              </div>
            </figure>
          );
        })}
      </div>
    </section>
  );
}

/**
 * The answers grouped by question, in the onboarding's order, the most picked
 * first; an unknown question last, by its id. «Звідки?» stays, with none,
 * while its answers have not come.
 */
function questionsOf(answers: readonly Answer[]) {
  const ids = [...new Set([...answers.map(({ question }) => question), 'source'])];
  const known = QUESTIONS.filter(({ id }) => ids.includes(id));
  const unknown = ids
    .filter((id) => !QUESTIONS.some((question) => question.id === id))
    .map((id) => ({ id, label: id }));
  return [...known, ...unknown].map(({ id, label }) => ({
    id,
    label,
    answers: answers
      .filter(({ question }) => question === id)
      .toSorted((one, two) => two.count - one.count),
  }));
}
