import { ANALYTICS_EVENT as E, ANALYTICS_PROPERTY as P, ONBOARDING_STEPS } from '@slovo/contracts';
import type { AnalyticsOnboardingChoices } from '@slovo/contracts/admin-api';

import type { AnalyticsRow } from '../ports';
import { figure, figureOf, readersBy, type TabFigures } from './figures/figure';
import { notificationHourKey } from './keys/notification-hour-key';
import { settingKey } from './keys/setting-key';

/** «Онбординг і налаштування» from PostHog: the funnel, the settings chosen and the NPS. */
export type OnboardingChoices = Omit<AnalyticsOnboardingChoices, 'fetchedAt'>;

/** How many times the Word's and the Reminder's Notification time was changed to an hour. */
export type NotificationHour = OnboardingChoices['notificationHours'][number];

/** The hours of the rows of slot and hour pairs, the earliest first; a row of another slot is dropped. */
function notificationHoursOf(rows: readonly AnalyticsRow[]): NotificationHour[] {
  const hours = new Map<number, { word: number; reminder: number }>();
  for (const { key, count } of rows) {
    const parsed = notificationHourKey.parse(key);
    if (parsed === undefined) continue;
    const counts = hours.get(parsed.hour) ?? { word: 0, reminder: 0 };
    counts[parsed.slot] += count;
    hours.set(parsed.hour, counts);
  }
  return [...hours].sort(([a], [b]) => a - b).map(([hour, counts]) => ({ hour, ...counts }));
}

/** The readers of each onboarding step, in the order of the steps. */
export type OnboardingFunnel = NonNullable<OnboardingChoices['funnel']>;

/** One onboarding step: its readers and the share of them not seen at the next step. */
export type FunnelStep = OnboardingFunnel['steps'][number];

/** The values one setting was changed to, the most chosen first. */
export type SettingChoices = OnboardingChoices['settings'][number];

/** The readers of each score from 0 to 10, and the NPS. */
export type NpsScores = NonNullable<OnboardingChoices['nps']>;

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
const SETTING_ROWS = 500;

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
function funnelOf(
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
function settingsOf(rows: readonly AnalyticsRow[]): SettingChoices[] {
  const values = new Map<string, AnalyticsRow[]>();
  for (const { key, count } of rows) {
    const parsed = settingKey.parse(key);
    if (parsed === undefined) continue;
    const { setting, value } = parsed;
    values.set(setting, [...(values.get(setting) ?? []), { key: value, count }]);
  }
  return SHOWN_SETTINGS.map((setting) => ({
    setting,
    values: [...(values.get(setting) ?? [])].sort(
      (a, b) => b.count - a.count || a.key.localeCompare(b.key),
    ),
  }));
}

/** Every score from 0 to 10 and the NPS; none without an answer. A key not a score is dropped. */
function npsOf(rows: readonly AnalyticsRow[]): NpsScores | null {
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

/** «Онбординг і налаштування» from PostHog. */
export const ONBOARDING_CHOICES: TabFigures<OnboardingChoices> = {
  // Who finished: `true` when they skipped the onboarding, `false` past its last step.
  funnel: figureOf(
    {
      steps: readersBy('onboardingSteps', E.onboardingStepViewed, P.step),
      finished: readersBy('onboardingFinished', E.onboardingFinished, P.skipped),
    },
    ({ steps, finished }) => funnelOf(steps, finished),
  ),
  settings: figure(
    {
      figure: 'settingChoices',
      kind: 'mostFrequent',
      event: E.settingChanged,
      by: { joined: settingKey.properties },
      limit: SETTING_ROWS,
    },
    settingsOf,
  ),
  nps: figure(readersBy('npsScores', E.npsAnswered, P.score), npsOf),
  notificationHours: figure({ kind: 'notificationHours' }, notificationHoursOf),
};
