import { ONBOARDING_STEPS } from '@slovo/contracts';

import type { AnalyticsRow } from '../ports';

/** «Онбординг і налаштування» from PostHog: the funnel, the settings chosen and the NPS. */
export interface OnboardingChoices {
  /** None while no onboarding step was seen in the period. */
  readonly funnel: OnboardingFunnel | null;
  /** The settings {@link SHOWN_SETTINGS} names, in its order, each with its values. */
  readonly settings: readonly SettingChoices[];
  /** None while no NPS was answered in the period. */
  readonly nps: NpsScores | null;
  /** The hours a Notification time was changed to, the earliest first; none while none was. */
  readonly notificationHours: readonly NotificationHour[];
}

/** How many times the Word's and the Reminder's Notification time was changed to an hour. */
export interface NotificationHour {
  /** 0 to 23. */
  readonly hour: number;
  readonly word: number;
  readonly reminder: number;
}

/** The hours of the rows of slot and hour pairs, the earliest first; a row of another slot is dropped. */
export function notificationHoursOf(rows: readonly AnalyticsRow[]): NotificationHour[] {
  const hours = new Map<number, { word: number; reminder: number }>();
  for (const { key, count } of rows) {
    const [slot, hour] = key.split(' ');
    const at = Number(hour);
    if ((slot !== 'word' && slot !== 'reminder') || !Number.isInteger(at) || at < 0 || at > 23)
      continue;
    const counts = hours.get(at) ?? { word: 0, reminder: 0 };
    counts[slot] += count;
    hours.set(at, counts);
  }
  return [...hours].sort(([a], [b]) => a - b).map(([hour, counts]) => ({ hour, ...counts }));
}

/** The readers of each onboarding step, in the order of the steps. */
export interface OnboardingFunnel {
  readonly steps: readonly FunnelStep[];
  /** The readers who finished the onboarding, past its last step or skipped. */
  readonly finished: number;
  /** The share of the readers who began that finished by skipping, in whole percent. */
  readonly skippedPercent: number;
}

/** One onboarding step: its readers and the share of them not seen at the next step. */
export interface FunnelStep {
  readonly step: string;
  readonly readers: number;
  /** In whole percent; none for a step off the line (the Rarity test, a step the backend doesn't know). */
  readonly lostPercent: number | null;
}

/** The values one setting was changed to, the most chosen first. */
export interface SettingChoices {
  readonly setting: string;
  readonly values: readonly AnalyticsRow[];
}

/** The readers of each score from 0 to 10, and the NPS. */
export interface NpsScores {
  /** Every score from 0 to 10, a score none gave as 0. */
  readonly scores: readonly AnalyticsRow[];
  readonly answers: number;
  /** The promoters' share less the detractors', in whole percent, from -100 to 100. */
  readonly score: number;
}

/** The settings «Онбординг і налаштування» shows, in the order of the app's Settings. */
export const SHOWN_SETTINGS = [
  'theme',
  'textSize',
  'narratorVoice',
  'noCounters',
  'selfCheck',
  'vibration',
  'sounds',
] as const;

/** How many setting and value pairs are read from PostHog. */
export const SETTING_ROWS = 500;

/** A step one may take on the way from one step to the next, so no one is lost on it. */
const SIDE_STEPS: ReadonlyMap<string, string> = new Map([['rarityTest', 'level']]);

const percentOf = (part: number, whole: number) =>
  whole === 0 ? 0 : Math.round((part / whole) * 100);

/**
 * The funnel from the readers of each step and of each way of finishing: the
 * steps on the line in the order of the steps, each side step after the step
 * it leaves from, a step the backend doesn't know last. The readers lost at a
 * step are those not seen at the next step on the line, or not finished past
 * the last one.
 */
export function funnelOf(
  steps: readonly AnalyticsRow[],
  finished: readonly AnalyticsRow[],
): OnboardingFunnel | null {
  if (steps.length === 0) return null;
  const readers = new Map(steps.map(({ key, count }) => [key, count]));
  const finishedReaders = finished.reduce((sum, { count }) => sum + count, 0);
  const skipped = finished.find(({ key }) => key === 'true')?.count ?? 0;
  const seen = ONBOARDING_STEPS.filter((step) => readers.has(step));
  const count = (step: string | undefined) => (step === undefined ? 0 : (readers.get(step) ?? 0));
  // A step seen by fewer readers than a later one is missing from older app versions (as
  // «Звідки» was): it stays off the line, so no one counts as lost before it or found after it.
  const line = seen.filter((step, index) =>
    seen.slice(index + 1).every((later) => count(later) <= count(step)),
  );
  const ordered: FunnelStep[] = seen.flatMap((step) => {
    const here = count(step);
    const at = line.indexOf(step);
    const next = at < 0 ? undefined : at + 1 < line.length ? count(line[at + 1]) : finishedReaders;
    const sides = [...SIDE_STEPS]
      .filter(([side, from]) => from === step && readers.has(side))
      .map(([side]) => ({ step: side, readers: readers.get(side) ?? 0, lostPercent: null }));
    return [
      {
        step,
        readers: here,
        lostPercent: next === undefined ? null : percentOf(Math.max(0, here - next), here),
      },
      ...sides,
    ];
  });
  const placed = new Set(ordered.map(({ step }) => step));
  const unknown = steps
    .filter(({ key }) => !placed.has(key))
    .sort((a, b) => a.key.localeCompare(b.key))
    .map(({ key, count }) => ({ step: key, readers: count, lostPercent: null }));
  const began = ordered[0]?.readers ?? Math.max(...steps.map(({ count }) => count));
  return {
    steps: [...ordered, ...unknown],
    finished: finishedReaders,
    skippedPercent: Math.min(100, percentOf(skipped, began)),
  };
}

/** The values of each shown setting from the rows of setting and value pairs, the most first. */
export function settingsOf(rows: readonly AnalyticsRow[]): SettingChoices[] {
  const values = new Map<string, AnalyticsRow[]>();
  for (const { key, count } of rows) {
    const space = key.indexOf(' ');
    if (space <= 0) continue;
    const setting = key.slice(0, space);
    values.set(setting, [...(values.get(setting) ?? []), { key: key.slice(space + 1), count }]);
  }
  return SHOWN_SETTINGS.map((setting) => ({
    setting,
    values: [...(values.get(setting) ?? [])].sort(
      (a, b) => b.count - a.count || a.key.localeCompare(b.key),
    ),
  }));
}

/** Every score from 0 to 10 and the NPS; none without an answer. A key not a score is dropped. */
export function npsOf(rows: readonly AnalyticsRow[]): NpsScores | null {
  const counts = new Map(rows.map(({ key, count }) => [key, count]));
  const scores = Array.from({ length: 11 }, (_, score) => ({
    key: String(score),
    count: counts.get(String(score)) ?? 0,
  }));
  const answers = scores.reduce((sum, { count }) => sum + count, 0);
  if (answers === 0) return null;
  const among = (from: number, to: number) =>
    scores.slice(from, to + 1).reduce((sum, { count }) => sum + count, 0);
  return {
    scores,
    answers,
    score: Math.round(((among(9, 10) - among(0, 6)) / answers) * 100),
  };
}
