import type { StudioMessenger } from '../studio-ports';

/** A problem of the studio the owner hears of; normal work is never one. */
export type StudioProblem =
  | { readonly kind: 'month-budget'; readonly spentUsd: number; readonly capUsd: number }
  | { readonly kind: 'day-cap'; readonly generations: number }
  | { readonly kind: 'render-failed'; readonly word: string; readonly error: string }
  | { readonly kind: 'server-render-locked'; readonly failuresInRow: number }
  | {
      readonly kind: 'server-minutes-cap';
      readonly minutes: number;
      readonly capMinutes: number;
    };

export type StudioProblemKind = StudioProblem['kind'];

const usd = (value: number) => `$${value.toFixed(2)}`;

/** The owner's message about a problem. */
export function problemText(problem: StudioProblem): string {
  switch (problem.kind) {
    case 'month-budget':
      return `Студія: місячний бюджет вичерпано (${usd(problem.spentUsd)} з ${usd(problem.capUsd)}). Нові генерації стоять до наступного місяця або до нового ліміту в адмінці.`;
    case 'day-cap':
      return `Студія: денний ліміт генерацій досягнуто (${String(problem.generations)}). Нові генерації — завтра або після зміни ліміту в адмінці.`;
    case 'render-failed':
      return `Студія: серверний рендер не вдався («${problem.word}»): ${problem.error}`;
    case 'server-render-locked':
      return `Студія: серверний рендер вимкнено після ${String(problem.failuresInRow)} збоїв поспіль. Відео робляться в браузері, доки ти не ввімкнеш його в адмінці.`;
    case 'server-minutes-cap':
      return `Студія: місячний ліміт хвилин серверного рендеру вичерпано (${String(problem.minutes)} з ${String(problem.capMinutes)} хв). До кінця місяця відео робляться в браузері.`;
  }
}

/** The Kyiv calendar day of an instant, as `YYYY-MM-DD`. */
const kyivDay = (at: Date) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Kyiv',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);

export interface StudioOwnerAlerts {
  /** Tells the owner, unless this kind of problem was already told this Kyiv day; true when sent now. */
  report(problem: StudioProblem): Promise<boolean>;
}

/**
 * The owner's alerts of the studio: one message per kind of problem per Kyiv
 * day. A message Telegram did not take is not counted, so the next report of
 * that problem tries again. Kept in memory: a restart may repeat a problem
 * once that day.
 */
export function createStudioOwnerAlerts({
  messenger,
  now,
}: {
  readonly messenger: Pick<StudioMessenger, 'tellOwner'>;
  readonly now: () => Date;
}): StudioOwnerAlerts {
  const told = new Map<StudioProblemKind, string>();
  return {
    async report(problem) {
      const day = kyivDay(now());
      if (told.get(problem.kind) === day) return false;
      const before = told.get(problem.kind);
      told.set(problem.kind, day);
      const sent = await messenger.tellOwner(problemText(problem)).catch(() => false);
      if (!sent) {
        if (before === undefined) told.delete(problem.kind);
        else told.set(problem.kind, before);
      }
      return sent;
    },
  };
}
