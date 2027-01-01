import { ANALYTICS_EVENT as E } from '@slovo/contracts';

import type { AnalyticsRow } from '../ports';
import { eventsBy, figureOf, type Figure } from './figures/figure';
import {
  pickChoiceKey,
  pickModeKey,
  pickOptionKey,
  type PickOptionKey,
  type PickRoundKey,
} from './keys/pick-key';

/** The shows of a pick Round a Distractor needs before it may be called likely right. */
export const LIKELY_RIGHT_MIN_ROUNDS = 20;
/** The shows a Distractor needs before it may be called not working. */
export const NOT_WORKING_MIN_SHOWS = 50;
/** The share of its shows, in percent, a Distractor picked less often than is not working. */
export const NOT_WORKING_PERCENT = 5;

/** What the players did with one Distractor of a pick Round. */
export interface DistractorTally {
  /** The times its Round was shown. */
  readonly rounds: number;
  /** The times it was among the options shown. */
  readonly shows: number;
  /** The times it was picked. */
  readonly picks: number;
  /** The times the right option of its Round was picked. */
  readonly rightPicks: number;
}

/** What the players' choices say of a Distractor. */
export type DistractorVerdict = 'likelyRight' | 'notWorking' | 'fine';

/**
 * The verdict on a Distractor (ticket #2698): «likely right» when it was
 * picked more often than the right option in at least 20 shows of its Round;
 * «not working» when it was picked in under 5 % of at least 50 shows of it
 * (Rodriguez 2005); else fine.
 */
export function distractorVerdict({
  rounds,
  shows,
  picks,
  rightPicks,
}: DistractorTally): DistractorVerdict {
  if (rounds >= LIKELY_RIGHT_MIN_ROUNDS && picks > rightPicks) return 'likelyRight';
  // In whole numbers, so 5 % itself is never under it.
  if (shows >= NOT_WORKING_MIN_SHOWS && picks * 100 < shows * NOT_WORKING_PERCENT) {
    return 'notWorking';
  }
  return 'fine';
}

/** A Distractor the players' choices mark, by its key, with its tally. */
export type SuspectDistractor = PickOptionKey & DistractorTally;

/** A mode's pick Rounds: how many were shown and the share answered right, in whole percent. */
export interface PickModeTotal {
  readonly mode: string;
  readonly rounds: number;
  readonly rightPercent: number;
}

/** «Вибір відповіді»: each mode's totals and the Distractors marked likely right or not working. */
export interface PickChoices {
  readonly modes: PickModeTotal[];
  readonly likelyRight: SuspectDistractor[];
  readonly notWorking: SuspectDistractor[];
}

const roundOf = ({ editionId, mode, entryId }: PickRoundKey) =>
  pickOptionKey.encode({ editionId, mode, entryId, option: '' });

/**
 * «Вибір відповіді» from the rows of the reads of `pickAnswered`: the shows
 * of each option, the picks of each option with whether they were right, and
 * each mode's Rounds with whether they were right. A Round's shows are its
 * picks, one an event; its right option is the one a right answer picked, or
 * the asked Entry itself, as in most modes, while nobody picked it. A row of
 * a key not of its kind is dropped. The likely right first by their picks,
 * the not working by their shows, the most first.
 */
export function pickChoicesOf({
  shows,
  choices,
  rounds,
}: {
  readonly shows: readonly AnalyticsRow[];
  readonly choices: readonly AnalyticsRow[];
  readonly rounds: readonly AnalyticsRow[];
}): PickChoices {
  const totals = new Map<string, { rounds: number; right: number }>();
  for (const { key, count } of rounds) {
    const parsed = pickModeKey.parse(key);
    if (parsed === undefined) continue;
    const total = totals.get(parsed.mode) ?? { rounds: 0, right: 0 };
    total.rounds += count;
    if (parsed.right) total.right += count;
    totals.set(parsed.mode, total);
  }
  const modes = [...totals]
    .filter(([, total]) => total.rounds > 0)
    .map(([mode, total]) => ({
      mode,
      rounds: total.rounds,
      rightPercent: Math.round((100 * total.right) / total.rounds),
    }))
    .sort((a, b) => b.rounds - a.rounds || a.mode.localeCompare(b.mode));

  /** Each Round's shows, right picks and right options, and each wrong option's picks. */
  const played = new Map<string, { rounds: number; rightPicks: number; right: Set<string> }>();
  const wrongPicks = new Map<string, { option: PickOptionKey; picks: number }>();
  for (const { key, count } of choices) {
    const parsed = pickChoiceKey.parse(key);
    if (parsed === undefined) continue;
    const round = roundOf(parsed);
    const tally = played.get(round) ?? { rounds: 0, rightPicks: 0, right: new Set<string>() };
    tally.rounds += count;
    if (parsed.right) {
      tally.rightPicks += count;
      tally.right.add(parsed.chosen);
    }
    played.set(round, tally);
    if (!parsed.right) {
      const { editionId, mode, entryId, chosen } = parsed;
      const option = { editionId, mode, entryId, option: chosen };
      const at = pickOptionKey.encode(option);
      wrongPicks.set(at, { option, picks: (wrongPicks.get(at)?.picks ?? 0) + count });
    }
  }

  const shown = new Map<string, { option: PickOptionKey; shows: number }>();
  for (const { key, count } of shows) {
    const parsed = pickOptionKey.parse(key);
    if (parsed === undefined) continue;
    const at = pickOptionKey.encode(parsed);
    shown.set(at, { option: parsed, shows: (shown.get(at)?.shows ?? 0) + count });
  }

  const isRight = ({ option, entryId, ...round }: PickOptionKey) =>
    option === entryId || (played.get(roundOf({ ...round, entryId }))?.right.has(option) ?? false);
  const tallyOf = (option: PickOptionKey): SuspectDistractor => {
    const key = pickOptionKey.encode(option);
    const round = played.get(roundOf(option));
    const picks = wrongPicks.get(key)?.picks ?? 0;
    return {
      ...option,
      rounds: round?.rounds ?? 0,
      // A Distractor picked was shown, though its shows were past the read's rows.
      shows: Math.max(shown.get(key)?.shows ?? 0, picks),
      picks,
      rightPicks: round?.rightPicks ?? 0,
    };
  };
  const options = new Map<string, PickOptionKey>();
  for (const [key, { option }] of [...shown, ...wrongPicks]) options.set(key, option);
  const wrong = [...options.values()].filter((option) => !isRight(option)).map(tallyOf);
  return {
    modes,
    likelyRight: wrong
      .filter((tally) => distractorVerdict(tally) === 'likelyRight')
      .sort((a, b) => b.picks - a.picks || b.rounds - a.rounds),
    notWorking: wrong
      .filter((tally) => distractorVerdict(tally) === 'notWorking')
      .sort((a, b) => b.shows - a.shows || a.picks - b.picks),
  };
}

/** How many option rows each read of the pick Rounds' choices reads from PostHog, the most first. */
const PICK_ROWS = 10_000;

/** «Вибір відповіді»: one figure, as every part of it reads the shows and the choices together. */
export const PICK_CHOICES: Figure<PickChoices> = figureOf(
  {
    shows: { kind: 'pickOptionShows', limit: PICK_ROWS },
    choices: {
      figure: 'pickChoices',
      kind: 'mostFrequent',
      event: E.pickAnswered,
      by: { joined: pickChoiceKey.properties },
      limit: PICK_ROWS,
    },
    rounds: eventsBy('pickRounds', E.pickAnswered, { joined: pickModeKey.properties }),
  },
  pickChoicesOf,
);
