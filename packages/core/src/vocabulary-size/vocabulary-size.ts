import { RARITIES, type Rarity, type Word } from '@slovo/contracts';

import type { Analytics } from '../analytics/analytics';
import type { Edition } from '../edition/edition';
import type { Entries } from '../entries/entries';
import { inGames } from '../entries/in-games';
import { LOWEST_RARITY, type RarityRangeSetting } from '../entries/rarity-range';
import { todayKey } from '../local-date';
import type { Clock, Random } from '../ports';
import { shuffled } from '../shuffled';
import type { UserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';
import type { VocabularySizeKept } from './records';

export type { VocabularySizeKept } from './records';

/** How many lists the Vocabulary Size Test asks, the commonest Words first. */
export const VOCABULARY_SIZE_LISTS = 4;
/** How many made-up words each list holds among its Words. */
const MADE_UP_A_LIST = 2;
/** How many Words, made-up words aside, each list holds. */
const WORDS_A_LIST = 14;
/** How many Words the test asks in all. */
const WORDS_ASKED = VOCABULARY_SIZE_LISTS * WORDS_A_LIST;
/** The fewest Words of a rarity the test asks, while the Language Pack has as many. */
const FEWEST_OF_A_RARITY = 4;
/** The share of the asked Words of a rarity the reader must know for it to be in the Rarity Range set. */
const IN_RANGE_SHARE = 0.5;
/**
 * The share of each rarity's Words a reader is guessed to know before the
 * test: it weighs where the test asks most, so the estimate's error is
 * smallest (Neyman allocation, each rarity by its Words times the spread of a
 * share near the guess).
 */
const GUESSED_SHARE: Readonly<Record<Rarity, number>> = {
  1: 0.9,
  2: 0.75,
  3: 0.55,
  4: 0.35,
  5: 0.2,
};
/** The share of the made-up words tapped above which the taps tell nothing of the reader's Words. */
const CLEAR_FALSE_SHARE = 0.5;
/** How many first letters two words share at most and still have other roots. */
const ROOT_LETTERS = 5;

/** A word of a list, as the reader sees it: a Word's Lemma, or a made-up word, with no Stress. */
export interface VocabularySizeItem {
  /** Its key in the run, which says nothing of whether it is made up. */
  readonly key: string;
  readonly text: string;
}

/** What the Vocabulary Size Test came to. */
export interface VocabularySizeResult extends VocabularySizeKept {
  /** Whether the Rarity Range in force is another than before the test. */
  readonly changed: boolean;
  /** The result before this one, if the reader took the test before. */
  readonly previous: VocabularySizeKept | undefined;
}

/**
 * How a run ends: with its result, or `unclear`, when nothing can be told
 * from the taps: more than half the made-up words tapped, or an estimate of 0.
 */
export type VocabularySizeOutcome =
  | { readonly kind: 'counted'; readonly result: VocabularySizeResult }
  | { readonly kind: 'unclear' };

/** One taking of the test: its lists, and how it ends. */
export interface VocabularySizeRun {
  /** The 4 lists of 16, the commonest Words first, each with 2 made-up words mixed in. */
  readonly lists: readonly (readonly VocabularySizeItem[])[];
  /**
   * Ends the run with the keys of the words the reader tapped: estimates the
   * Words of the Language Pack the reader knows, keeps the result with its
   * date, sets the top of the Rarity Range and sends its Analytics event. An
   * unclear run keeps, sets and sends nothing. It sets no Knowledge Mark,
   * starts no Review, makes nothing Seen and earns no XP. A second call
   * resolves to the first's outcome; one that rejected can be called again.
   */
  finish(tapped: Iterable<string>): Promise<VocabularySizeOutcome>;
}

/** The Vocabulary Size Test «Скільки слів ти знаєш?». */
export interface VocabularySize {
  /**
   * Draws a new run: 56 live Words of the Language Pack spread over the 5
   * rarities where they make the estimate's error smallest, the Mix and the
   * Rarity Range and the Hidden Entries aside, none Retired or kept out of the games, no two
   * sharing a root, and 8 of the Edition's made-up words, none a Lemma of the
   * pack. None while the Edition turns the test off (or a remote switch
   * does), or while the pack or the made-up words are too few.
   */
  draw(): Promise<VocabularySizeRun | undefined>;
  /** The latest result kept, synced from every device; none before a first. */
  last(): Promise<VocabularySizeKept | undefined>;
  /** Calls `listener` after each result kept, here or by Sync; returns the call that stops it. */
  watch(listener: () => void): () => void;
}

/** A drawn word with what the run knows of it: a Word's rarity, or that it is made up. */
type Drawn = { readonly text: string } & (
  { readonly madeUp: false; readonly rarity: Rarity } | { readonly madeUp: true }
);

export function createVocabularySize({
  edition,
  entries,
  rarityRange,
  userState,
  clock,
  random,
  analytics,
}: {
  edition: Pick<Edition, 'isFeatureEnabled' | 'vocabularySizeMadeUpWords'>;
  entries: Pick<Entries, 'liveWords'>;
  rarityRange: Pick<RarityRangeSetting, 'set' | 'state'>;
  userState: Pick<UserState, 'list' | 'write' | 'watch'>;
  clock: Clock;
  random: Random;
  analytics?: Pick<Analytics, 'track'> | undefined;
}): VocabularySize {
  const records = userStateRecords.vocabularySizeResults;

  async function last(): Promise<VocabularySizeKept | undefined> {
    const kept = await userState.list(records);
    const latest = [...kept.keys()].sort().at(-1);
    return latest === undefined ? undefined : kept.get(latest);
  }

  async function finish(
    words: readonly Word[],
    drawn: ReadonlyMap<string, Drawn>,
    tapped: ReadonlySet<string>,
  ): Promise<VocabularySizeOutcome> {
    const items = [...drawn].map(([key, item]) => ({ ...item, tapped: tapped.has(key) }));
    const madeUp = items.filter((item) => item.madeUp);
    const madeUpTapped = madeUp.filter((item) => item.tapped).length;
    const falseShare = madeUpTapped / madeUp.length;
    const knownShare = (rarity: Rarity): number | undefined => {
      const asked = items.filter((item) => !item.madeUp && item.rarity === rarity);
      if (asked.length === 0) return undefined;
      return knownCorrected(asked.filter((item) => item.tapped).length / asked.length, falseShare);
    };
    const shares = new Map(RARITIES.map((rarity) => [rarity, knownShare(rarity)]));
    const total = words.length;
    const raw = words.reduce((sum, word) => sum + (shares.get(word.rarity) ?? 0), 0);
    const top =
      RARITIES.findLast((rarity) => (shares.get(rarity) ?? 0) >= IN_RANGE_SHARE) ?? LOWEST_RARITY;
    const estimate = roundedEstimate(raw, total);
    if (estimate === 0 || falseShare > CLEAR_FALSE_SHARE) return { kind: 'unclear' };
    const previous = await last();
    const kept: VocabularySizeKept = { estimate, total, top, date: todayKey(clock) };
    // The result first: one that can't be kept leaves the Rarity Range as it was.
    await userState.write(records.record(clock.now().toISOString()).change(kept));
    const before = rarityRange.state;
    await rarityRange.set({ from: LOWEST_RARITY, to: top });
    const { from, to } = rarityRange.state;
    // Out of turn: the result never waits for the network.
    void analytics
      ?.track('vocabularySizeFinished', { estimate: kept.estimate, madeUpTapped })
      .catch(() => undefined);
    const changed = from !== before.from || to !== before.to;
    return { kind: 'counted', result: { ...kept, changed, previous } };
  }

  return {
    async draw() {
      if (!edition.isFeatureEnabled('vocabularySize')) return undefined;
      const words = await entries.liveWords();
      const lists = drawLists(words, edition.vocabularySizeMadeUpWords ?? [], random);
      if (lists === undefined) return undefined;
      const drawn = new Map<string, Drawn>();
      const shown = lists.map((list, index) =>
        list.map((item, place) => {
          const key = `${String(index + 1)}.${String(place + 1)}`;
          drawn.set(key, item);
          return { key, text: item.text };
        }),
      );
      let ended: Promise<VocabularySizeOutcome> | undefined;
      return {
        lists: shown,
        finish(tapped) {
          ended ??= finish(words, drawn, new Set(tapped)).catch((error: unknown) => {
            ended = undefined;
            throw error;
          });
          return ended;
        },
      };
    },
    last,
    watch(listener) {
      return userState.watch((written) => {
        if ([...written].some((key) => key.startsWith(records.prefix))) listener();
      });
    },
  };
}

/**
 * The share of a rarity's Words the reader knows, from the share tapped, set
 * back by the share of made-up words tapped (`false`), as a reader who taps
 * words they don't know taps made-up ones as often: none when every made-up
 * word was tapped.
 */
function knownCorrected(tapped: number, falseShare: number): number {
  if (falseShare >= 1) return 0;
  return Math.max(0, (tapped - falseShare) / (1 - falseShare));
}

/**
 * The estimate as the result shows it: to a thousand, under 1 000 to a
 * hundred, never over the total.
 */
function roundedEstimate(raw: number, total: number): number {
  const step = raw >= 1000 ? 1000 : 100;
  const rounded = Math.round(raw / step) * step;
  return rounded <= total ? rounded : Math.floor(total / step) * step;
}

/** A word as two are compared for a root: lower case, its apostrophes left out. */
const rootForm = (text: string) => text.toLocaleLowerCase().replace(/['’ʼ]/g, '');

/**
 * Whether two words likely share a root: they begin with the same
 * `ROOT_LETTERS` letters, or a short one is all but its last letter the
 * start of the other. A cautious guess, for no Word names its root.
 */
function shareRoot(one: string, other: string): boolean {
  const [a, b] = [rootForm(one), rootForm(other)];
  let common = 0;
  while (common < a.length && common < b.length && a[common] === b[common]) common += 1;
  return common >= Math.min(ROOT_LETTERS, Math.min(a.length, b.length) - 1);
}

/**
 * How many Words of each rarity to ask: the fewest each first, then one at a
 * time to the rarity furthest under its Neyman share, while it has more.
 * Nothing when the Words can't fill the test.
 */
function wordsToAsk(
  counts: ReadonlyMap<Rarity, number>,
  available: ReadonlyMap<Rarity, number>,
): ReadonlyMap<Rarity, number> | undefined {
  const weight = (rarity: Rarity) => {
    const share = GUESSED_SHARE[rarity];
    return (counts.get(rarity) ?? 0) * Math.sqrt(share * (1 - share));
  };
  const weights = RARITIES.reduce((sum, rarity) => sum + weight(rarity), 0);
  const asked = new Map(
    RARITIES.map((rarity) => [rarity, Math.min(available.get(rarity) ?? 0, FEWEST_OF_A_RARITY)]),
  );
  const askedIn = () => [...asked.values()].reduce((sum, count) => sum + count, 0);
  while (askedIn() < WORDS_ASKED) {
    const under = (rarity: Rarity) =>
      (WORDS_ASKED * weight(rarity)) / weights - (asked.get(rarity) ?? 0);
    const next = RARITIES.filter(
      (rarity) => (asked.get(rarity) ?? 0) < (available.get(rarity) ?? 0),
    ).reduce<Rarity | undefined>(
      (best, rarity) => (best === undefined || under(rarity) > under(best) ? rarity : best),
      undefined,
    );
    if (next === undefined) return undefined;
    asked.set(next, (asked.get(next) ?? 0) + 1);
  }
  return asked;
}

/** The test's 4 lists, the commonest Words first, or nothing when the pack or the made-up words are too few. */
function drawLists(
  words: readonly Word[],
  madeUpWords: readonly string[],
  random: Random,
): Drawn[][] | undefined {
  const askable = words.filter((word) => !word.retired && inGames(word));
  // Pick in a drawn order, skipping a Word that shares a root with one picked.
  const picked: Word[] = [];
  const pick = (word: Word) => {
    if (picked.some((other) => shareRoot(other.lemma, word.lemma))) return false;
    picked.push(word);
    return true;
  };
  const byRarity = new Map(
    RARITIES.map((rarity) => [
      rarity,
      shuffled(
        askable.filter((word) => word.rarity === rarity),
        random,
      ),
    ]),
  );
  const counts = new Map(
    RARITIES.map((rarity) => [rarity, words.filter((word) => word.rarity === rarity).length]),
  );
  const available = new Map(RARITIES.map((rarity) => [rarity, byRarity.get(rarity)?.length ?? 0]));
  const asked = wordsToAsk(counts, available);
  if (asked === undefined) return undefined;
  const ofRarity = RARITIES.map((rarity) => {
    const wanted = asked.get(rarity) ?? 0;
    const chosen: Word[] = [];
    for (const word of byRarity.get(rarity) ?? []) {
      if (chosen.length === wanted) break;
      if (pick(word)) chosen.push(word);
    }
    return chosen;
  });
  // The commonest first; within a rarity, in the drawn order.
  const ordered = ofRarity.flat();
  if (ordered.length < WORDS_ASKED) return undefined;
  const lemmas = new Set(words.map((word) => rootForm(word.lemma)));
  const madeUp = shuffled(
    madeUpWords.filter((text) => !lemmas.has(rootForm(text))),
    random,
  );
  const lists: Drawn[][] = [];
  for (let index = 0; index < VOCABULARY_SIZE_LISTS; index += 1) {
    const list: Drawn[] = ordered
      .slice(index * WORDS_A_LIST, (index + 1) * WORDS_A_LIST)
      .map((word) => ({ text: word.lemma, madeUp: false, rarity: word.rarity }));
    for (let added = 0; added < MADE_UP_A_LIST; added += 1) {
      const place = madeUp.findIndex((text) => list.every((item) => !shareRoot(item.text, text)));
      if (place === -1) return undefined;
      const [text] = madeUp.splice(place, 1);
      if (text === undefined) return undefined;
      list.push({ text, madeUp: true });
    }
    lists.push(shuffled(list, random));
  }
  return lists;
}
