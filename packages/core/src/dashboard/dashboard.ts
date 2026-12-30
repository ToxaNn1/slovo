import type { Category, Mood, Word } from '@slovo/contracts';

import type { Edition } from '../edition/edition';
import type { Entries } from '../entries/entries';
import { renderStress, stressedVowelsOf } from '../entries/stress';
import type { Cycle } from '../feed/cycle';
import type { Feed } from '../feed/feed';
import type { WordOfTheDay } from '../feed/word-of-the-day';
import { dateKeyOf, todayDate, type LocalDate } from '../local-date';
import type { Clock } from '../ports';
import { createSubscribers } from '../in-turn';
import type { MoodCheckIns } from '../mood/mood';
import type { WordOfTheDayArchive, WordOfTheDayArchiveDay } from '../saved/word-of-the-day-archive';
import type { CorrectionTypeTile, CorrectionTypes } from './correction-types';
import type { CuratedCollectionCard, CuratedCollections } from './curated-collections';

/** How many archive days «Попередні слова» shows at most. */
const PREVIOUS_WORDS = 3;

/**
 * The Word of the Day hero: unrevealed until «Розкрий слово», revealed with
 * its Lemma, Stress and short Definition once the Word is Seen in the current
 * Cycle. Revealed is derived from Seen, never stored. Its `number`
 * is the reader's own count of Words of the Day, «№312»: the kept archive days
 * before today, plus one.
 */
export type WordOfTheDayHero =
  | {
      readonly state: 'unrevealed';
      readonly wordId: string;
      readonly date: LocalDate;
      readonly number: number;
    }
  | {
      readonly state: 'revealed';
      readonly wordId: string;
      readonly date: LocalDate;
      readonly number: number;
      /** The Lemma with Stress, as the Word card shows it. */
      readonly lemmaWithStress: string;
      /** The stressed vowels of the Lemma, in order, as VoiceOver names them. */
      readonly stressedVowels: readonly string[];
      /** The short Definition: the Word's primary Definition. */
      readonly definition: string;
      readonly partOfSpeech: Word['partOfSpeech'];
      readonly gender: Word['gender'];
      readonly rarity: Word['rarity'];
    };

/**
 * One block of the Dashboard, in display order. Each kind is its own member
 * of the union, so a later block (previous Words, Mood, the rails) is one
 * more member and one more line in `blocksOf`.
 */
export type DashboardBlock =
  | WordOfTheDayBlock
  | MoodBlock
  | PreviousWordsBlock
  | CuratedCollectionsBlock
  | CategoriesBlock
  | CorrectionTypesBlock;

/** The Word of the Day hero's block, first on the Dashboard. */
export interface WordOfTheDayBlock {
  readonly kind: 'wordOfTheDay';
  readonly hero: WordOfTheDayHero;
}

/**
 * The Mood check-in's block, after the hero: asking «Як настрій?» with the
 * five moods, or today's chosen Mood with its reply. A skipped day has no
 * block till tomorrow.
 */
export interface MoodBlock {
  readonly kind: 'mood';
  /** The five moods to choose from, in display order. */
  readonly moods: readonly Mood[];
  readonly check:
    | { readonly state: 'asking' }
    | {
        readonly state: 'chosen';
        readonly mood: Mood;
        /**
         * The line under the check-in that says what the Mood changed in the
         * Feed, while `moodEffect` is on: then a second tap on the
         * chosen Mood unpicks it.
         */
        readonly effect: string | undefined;
      };
}

/**
 * «Минулі Слова дня», after the Mood check-in: the three newest days of the
 * Word of the Day archive before today, newest first. A Retired Word stays;
 * with no such day there is no block. A tap opens the Entry card
 * as Search does, making nothing Seen.
 */
export interface PreviousWordsBlock {
  readonly kind: 'previousWords';
  /** One to three days, newest first. */
  readonly days: readonly WordOfTheDayArchiveDay[];
}

/**
 * The Correction Types rail's block, last, after the Categories: a
 * tile per Correction Type with live Corrections, with N and X «розібрано».
 * No tile, no block. With `correctionCategoryScreens` on it carries the
 * Categories of Corrections in pack order, whose grid, k2, its header opens;
 * off, none, and the header is a plain title (spec #1604).
 */
export interface CorrectionTypesBlock {
  readonly kind: 'correctionTypes';
  readonly tiles: readonly CorrectionTypeTile[];
  readonly categories: readonly Category[];
}

/**
 * The Categories rail's block, «Категорії», after «SLOVO пропонує»: every
 * Category of Words of the Language Pack, in its order, with
 * `categoryScreens` on. Its header opens the grid of them all.
 */
export interface CategoriesBlock {
  readonly kind: 'categories';
  readonly categories: readonly Category[];
}

/**
 * The Curated Collections rail's block, «SLOVO пропонує», after «Попередні
 * слова» and before «Категорії»: ten cards at most of the
 * collections published by today, the unopened first, and the header's count
 * of them all. No card, no block.
 */
export interface CuratedCollectionsBlock {
  readonly kind: 'curatedCollections';
  readonly cards: readonly CuratedCollectionCard[];
  /** Every collection published by today, which the header counts. */
  readonly published: number;
}

/**
 * The Dashboard: the home's blocks for the local day the
 * composition turned to last. They follow the day change and Seen.
 */
export interface Dashboard {
  /** The blocks in display order. A change makes a new array and tells the subscribers. */
  readonly blocks: readonly DashboardBlock[];
  /** Calls `listener` after each change of the blocks. Returns the call that stops it. */
  subscribe(listener: () => void): () => void;
  /** «Розкрити»: makes today's Word of the Day Seen through the Feed's Seen; the hero turns revealed. */
  reveal(): Promise<void>;
}

export async function openDashboard({
  edition,
  entries,
  cycle,
  wordOfTheDay,
  feed,
  mood,
  archive,
  clock,
  correctionTypes,
  curatedCollections,
  seen,
  dayTurned,
  eligibility,
}: {
  edition: Pick<Edition, 'isFeatureEnabled'>;
  entries: Entries;
  cycle: Pick<Cycle, 'isSeen'>;
  wordOfTheDay: Pick<WordOfTheDay, 'chosen'>;
  feed: Pick<Feed, 'wordOfTheDay' | 'seeWordOfTheDay'>;
  mood: Pick<MoodCheckIns, 'today' | 'moods' | 'subscribe'>;
  archive: Pick<WordOfTheDayArchive, 'list'>;
  /** Tells today, whose archive day is the hero's. */
  clock: Clock;
  correctionTypes: Pick<CorrectionTypes, 'tiles' | 'subscribe'>;
  curatedCollections: Pick<CuratedCollections, 'rail' | 'published' | 'subscribe'>;
  seen: { subscribe(listener: (entryId: string) => unknown): unknown };
  dayTurned: { subscribe(listener: (day: LocalDate) => unknown): unknown };
  /**
   * A change of eligibility, such as an Entry Hidden or restored, told after
   * the Feed follows it, so the hero shows the Word of the Day the Feed does.
   */
  eligibility: { subscribe(listener: () => unknown): unknown };
}): Promise<Dashboard> {
  const subscribers = createSubscribers();
  const wordOfTheDayOn = edition.isFeatureEnabled('wordOfTheDay');
  const moodOn = edition.isFeatureEnabled('mood');
  const moodEffectOn = edition.isFeatureEnabled('moodEffect');
  const previousWordsOn = edition.isFeatureEnabled('previousWords');
  const categoriesOn = edition.isFeatureEnabled('categoryScreens');
  const correctionCategoriesOn = edition.isFeatureEnabled('correctionCategoryScreens');

  async function hero(): Promise<WordOfTheDayHero | undefined> {
    // The Feed chooses a day's Word of the Day, past what it showed.
    const today = wordOfTheDay.chosen() ?? (await feed.wordOfTheDay());
    if (today === undefined) return undefined;
    const { wordId, date } = today;
    const number = archiveDaysBefore(date).length + 1;
    const word = cycle.isSeen(wordId) ? await entries.get(wordId) : undefined;
    if (word?.kind !== 'word') return { state: 'unrevealed', wordId, date, number };
    return {
      state: 'revealed',
      wordId,
      date,
      number,
      lemmaWithStress: renderStress(word),
      stressedVowels: stressedVowelsOf(word),
      definition: word.primaryDefinition,
      partOfSpeech: word.partOfSpeech,
      gender: word.gender,
      rarity: word.rarity,
    };
  }

  function moodBlock(): MoodBlock | undefined {
    const check = mood.today;
    if (!moodOn || check.state === 'skipped') return undefined;
    if (check.state === 'asking') return { kind: 'mood', moods: mood.moods, check };
    const effect = moodEffectOn ? check.mood.effect : undefined;
    return { kind: 'mood', moods: mood.moods, check: { ...check, effect } };
  }

  /** The kept archive days before `day`, newest first. */
  function archiveDaysBefore(day: LocalDate): readonly WordOfTheDayArchiveDay[] {
    const dayKey = dateKeyOf(day);
    return archive.list.filter(({ date }) => dateKeyOf(date) < dayKey);
  }

  function previousWords(): PreviousWordsBlock | undefined {
    // Today's day is the hero's, so it is left out.
    const days = archiveDaysBefore(todayDate(clock)).slice(0, PREVIOUS_WORDS);
    return days.length === 0 ? undefined : { kind: 'previousWords', days };
  }

  async function blocksOf(): Promise<readonly DashboardBlock[]> {
    const blocks: DashboardBlock[] = [];
    const wordOfTheDayHero = wordOfTheDayOn ? await hero() : undefined;
    if (wordOfTheDayHero !== undefined)
      blocks.push({ kind: 'wordOfTheDay', hero: wordOfTheDayHero });
    const moodCheckIn = moodBlock();
    if (moodCheckIn !== undefined) blocks.push(moodCheckIn);
    const previous = previousWordsOn ? previousWords() : undefined;
    if (previous !== undefined) blocks.push(previous);
    const { rail, published } = curatedCollections;
    if (rail.length > 0) blocks.push({ kind: 'curatedCollections', cards: rail, published });
    const categories = categoriesOn ? await entries.categoriesWithEntries('word') : [];
    if (categories.length > 0) blocks.push({ kind: 'categories', categories });
    const { tiles } = correctionTypes;
    // The Categories of Corrections ride only on the Correction Types block: with no
    // Correction Type tile there is no door to k2, which then returns to the Dashboard,
    // even with `correctionCategoryScreens` on.
    if (tiles.length > 0) {
      const categories = correctionCategoriesOn
        ? await entries.categoriesWithEntries('correction')
        : [];
      blocks.push({ kind: 'correctionTypes', tiles, categories });
    }
    return blocks;
  }

  let blocks = await blocksOf();
  let shownKey = keyOf(blocks);
  // The refreshes started, and the newest whose read was put in place, so one
  // that ends after a newer one never puts back what it read, and one a newer
  // failed read leaves is put in place all the same.
  let started = 0;
  let applied = 0;
  async function refresh(): Promise<void> {
    started += 1;
    const mine = started;
    const next = await blocksOf();
    if (mine < applied) return;
    applied = mine;
    const key = keyOf(next);
    if (key === shownKey) return;
    blocks = next;
    shownKey = key;
    subscribers.tell();
  }
  /**
   * A refresh nobody awaits. One whose read fails rejects nothing: the blocks
   * stay as they were, and the next change reads again.
   */
  const refreshUnawaited = () => void refresh().catch(() => undefined);
  seen.subscribe(() => refresh());
  dayTurned.subscribe(() => refresh());
  eligibility.subscribe(() => refresh());
  mood.subscribe(refreshUnawaited);
  correctionTypes.subscribe(refreshUnawaited);
  curatedCollections.subscribe(refreshUnawaited);

  return {
    get blocks() {
      return blocks;
    },
    subscribe: subscribers.subscribe,
    async reveal() {
      await feed.seeWordOfTheDay();
      await refresh();
    },
  };
}

/** What a reader sees of the blocks, so an unchanged day tells no one. */
function keyOf(blocks: readonly DashboardBlock[]): string {
  return blocks.map(blockKeyOf).join('|');
}

function blockKeyOf(block: DashboardBlock): string {
  switch (block.kind) {
    case 'wordOfTheDay': {
      const { hero } = block;
      return `${hero.state}:${hero.wordId}:${dateKeyOf(hero.date)}:${String(hero.number)}`;
    }
    case 'mood': {
      const { check } = block;
      return check.state === 'chosen' ? `mood:chosen:${check.mood.id}` : 'mood:asking';
    }
    case 'previousWords':
      return `previousWords:${block.days
        .map(({ date, row }) => `${dateKeyOf(date)}=${row.entryId}`)
        .join(',')}`;
    case 'categories':
      return `categories:${block.categories.map(({ id }) => id).join(',')}`;
    case 'correctionTypes':
      return `correctionTypes:${block.tiles
        .map(
          ({ type, total, workedThrough }) => `${type}=${String(workedThrough)}/${String(total)}`,
        )
        .join(',')}`;
    case 'curatedCollections':
      return `curatedCollections:${String(block.published)}:${block.cards
        .map(({ collection: { id }, state, added }) => `${id}=${state}${added ? '+added' : ''}`)
        .join(',')}`;
  }
}
