import type { Cycle } from './cycle';
import type { Entries } from '../entries/entries';
import { createInTurn } from '../in-turn';
import { todayKey, parseLocalDate, type LocalDate } from '../local-date';
import type { Clock } from '../ports';
import { createReservedWords } from './reserved-words';
import { staged, writeStaged, type StagedPiece } from '../user-state/staged-write';
import type { UserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';

/** The Word of the Day of one local day. */
export interface WordOfTheDayChoice {
  readonly wordId: string;
  readonly date: LocalDate;
}

/**
 * The Word of the Day: one Word unseen in the Cycle, chosen once per local
 * day in the clock's time zone and kept in the user state with its date. Its
 * record is read once, when it opens, like the Cycle it chooses from, so open
 * one per app session over that Cycle and share it; only while today has no
 * Word kept does it read the Reserved Words for this morning's (ADR 0013). A
 * choice is made in memory only once it is written.
 *
 * A day has one Word of the Day, pinned for the whole day: revealed or not,
 * it stays the day's when a change of the Rarity Range takes it out of the
 * Cycle, such as the onboarding's Rarity Test after its first Word. Hidden,
 * Retired or out of the Mix, another Word stands in for it, chosen once and
 * kept with it; once it is eligible again, such as restored from the Hidden
 * Entries, it is the day's Word of the Day again, so the Dashboard and the
 * Feed, which both ask here, always show the same Word.
 */
export interface WordOfTheDay {
  /**
   * Today's Word of the Day if it is chosen already and still eligible, or
   * only out of the Rarity Range: the pinned Word, else the Word standing in
   * for it, so a pinned Word Retired or Hidden since with no Word standing
   * in reads as none chosen. Never chooses one.
   */
  chosen(): WordOfTheDayChoice | undefined;
  /**
   * Follows a change of eligibility, once the Cycle has: reads whether
   * today's Word of the Day, out of the Cycle now, is out of it by the
   * Rarity Range alone, so it stays the day's.
   */
  followEligibility(): Promise<void>;
  /**
   * Takes the Word the notification plan Reserved for this morning as
   * today's Word of the Day, when today has none yet or it is no longer
   * eligible, and that Word is eligible, unseen and not the day before's.
   * Nothing changes otherwise: it never chooses another Word and never starts
   * a Cycle, so the composition can call it when a new day comes.
   */
  takeMorningWord(): Promise<void>;
  /**
   * Today's Word of the Day, chosen first when today has none yet or it is
   * no longer eligible: the Word the notification plan Reserved for this
   * morning while it is eligible, unseen and not the day before's (see
   * `takeMorningWord`), else the next unseen Word in the Cycle order, other than
   * the day before's, so every day starts with a new Word. Words in `avoid` are passed
   * over while the Cycle has other unseen Words.
   *
   * When every Word is Seen but a Correction or an Idiom of the Cycle isn't,
   * the Cycle goes on: the day takes a Seen Word, the next in the
   * Cycle order after the day before's. Only when every Entry of the Cycle is
   * Seen does it start a new Cycle first (`startedCycle`), where nothing is
   * Seen and `avoid` no longer counts. The new Cycle and the choice are kept
   * in one write, so neither is kept without the other. Returns nothing when
   * the Cycle covers no Word.
   */
  today(options?: {
    avoid?: ReadonlySet<string>;
  }): Promise<(WordOfTheDayChoice & { readonly startedCycle: boolean }) | undefined>;
}

const { wordOfTheDay: wordOfTheDayRecord } = userStateRecords;

export async function openWordOfTheDay({
  cycle,
  entries,
  userState,
  clock,
}: {
  cycle: Cycle;
  /** Tells a Word out of the Cycle by the Rarity Range alone. */
  entries: Pick<Entries, 'eligibleWordsOfAnyRarity'>;
  userState: UserState;
  clock: Clock;
}): Promise<WordOfTheDay> {
  let record = await userState.read(wordOfTheDayRecord);
  const reservedWords = createReservedWords({ userState });
  /**
   * Today's pinned Word of the Day and the Word standing in for it that the
   * Rarity Range alone takes out of the Cycle, Seen or not.
   */
  let aboveRange: ReadonlySet<string> = new Set();

  async function followEligibility(): Promise<void> {
    const today = record?.date === todayKey(clock) ? record : undefined;
    const outOfCycle = [today?.entryId, today?.standIn].filter(
      (id): id is string => id !== undefined && !cycle.covers(id),
    );
    if (outOfCycle.length === 0) {
      aboveRange = new Set();
      return;
    }
    const eligible = new Set((await entries.eligibleWordsOfAnyRarity()).map(({ id }) => id));
    aboveRange = new Set(outOfCycle.filter((id) => eligible.has(id)));
  }
  await followEligibility();

  /**
   * The next of the unseen Words in the Cycle order, other than the day
   * before's where it can be.
   */
  function nextWordId(
    unseen: readonly string[],
    dayBefore: string | undefined,
    avoid: ReadonlySet<string>,
  ) {
    const fresh = unseen.filter((id) => id !== dayBefore);
    return fresh.find((id) => !avoid.has(id)) ?? fresh[0] ?? unseen[0];
  }

  /** The Word after the day before's in the Cycle order, round and round, while the Cycle goes on. */
  function wordAfter(
    order: readonly string[],
    dayBefore: string | undefined,
    avoid: ReadonlySet<string>,
  ) {
    const at = dayBefore === undefined ? -1 : order.indexOf(dayBefore);
    return nextWordId([...order.slice(at + 1), ...order.slice(0, at + 1)], dayBefore, avoid);
  }

  /** Whether a Word kept for today is still today's: in the Cycle, or out of it by the Rarity Range alone. */
  function stays(id: string | undefined): id is string {
    return id !== undefined && (cycle.covers(id) || aboveRange.has(id));
  }

  /**
   * The Word of today's record, the pinned one while it is eligible, else the
   * one standing in for it, unless today needs a Word of the Day chosen.
   */
  function kept(today: string): string | undefined {
    if (record?.date !== today) return undefined;
    const { entryId, standIn } = record;
    if (stays(entryId)) return entryId;
    // A pinned Word no longer eligible, such as one Hidden or Retired since, has a Word standing in.
    return stays(standIn) ? standIn : undefined;
  }

  /** The Word of the Day of the date before today, not today's record when it is chosen again. */
  function dayBeforeOf(today: string): string | undefined {
    return record?.date === today ? record.dayBefore : record?.entryId;
  }

  /**
   * Makes `entryId` today's Word of the Day, with the `also` piece in the
   * same write: the pinned one, or the one standing in for today's pinned
   * Word when today has one already.
   */
  async function choose(entryId: string, today: string, also?: StagedPiece) {
    const dayBefore = dayBeforeOf(today);
    const chosen =
      record?.date === today
        ? { entryId: record.entryId, date: today, dayBefore, standIn: entryId }
        : { entryId, date: today, dayBefore };
    await writeStaged(userState, [
      also,
      staged(wordOfTheDayRecord.change(chosen), () => {
        record = chosen;
      }),
    ]);
  }

  /** The Word Reserved for this morning, if today takes it, kept as today's Word of the Day. */
  async function chooseMorningWord(today: string): Promise<string | undefined> {
    const reserved = await reservedWords.morningWordOf(parseLocalDate(today));
    if (reserved === undefined || reserved === dayBeforeOf(today)) return undefined;
    if (!cycle.unseen().words.includes(reserved)) return undefined;
    await choose(reserved, today);
    return reserved;
  }

  // One choice at a time, so the plan and the Feed never choose apart.
  const inTurn = createInTurn();

  return {
    followEligibility,
    chosen() {
      const today = todayKey(clock);
      const wordId = kept(today);
      return wordId === undefined ? undefined : { wordId, date: parseLocalDate(today) };
    },
    takeMorningWord: () =>
      inTurn(async () => {
        const today = todayKey(clock);
        if (kept(today) === undefined) await chooseMorningWord(today);
      }),
    today: ({ avoid = new Set<string>() } = {}) =>
      inTurn(async () => {
        const today = todayKey(clock);
        const date = parseLocalDate(today);
        const id = kept(today) ?? (await chooseMorningWord(today));
        if (id !== undefined) return { wordId: id, date, startedCycle: false };
        const dayBefore = dayBeforeOf(today);
        const unseen = cycle.unseen();
        let next = nextWordId(unseen.words, dayBefore, avoid);
        // Every Word is Seen, but the Cycle goes on while another kind is unseen.
        const othersUnseen =
          unseen.corrections.length +
          unseen.idioms.length +
          unseen.synonymRows.length +
          unseen.tips.length;
        if (next === undefined && othersUnseen > 0) {
          next = wordAfter(cycle.order().words, dayBefore, avoid);
        }
        // Every Entry is Seen, so the day starts a new Cycle, where nothing is Seen.
        const started =
          next === undefined && cycle.order().words.length > 0 ? await cycle.start() : undefined;
        if (started !== undefined) next = nextWordId(started.order.words, dayBefore, new Set());
        if (next === undefined) return undefined;
        await choose(next, today, started);
        return { wordId: next, date, startedCycle: started !== undefined };
      }),
  };
}
