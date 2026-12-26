import type { Analytics } from '../analytics/analytics';
import { answerOf } from '../backend';
import type {
  Correction,
  Entry,
  Idiom,
  LanguageTraits,
  SynonymRow,
  Tip,
  Word,
} from '@slovo/contracts';

import type { Edition } from '../edition/edition';
import { byKind, featureOfKind, type ByKind, type MixKind } from '../entries/entry-kinds';
import { entryOn } from '../entries/mix';
import type { OwnWord, OwnWords } from '../own-words/own-words';
import type { Backend, Clock, ContentReadPort } from '../ports';
import { sharesStatistics, type StatisticsConsent } from '../statistics/statistics-consent';
import type { UserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';
import type { TextComparison } from '../text/text-comparison';
import { searchWordOf } from './search-word';

/** The shortest query Search answers, in letters of its Comparison Key. */
const SHORTEST_QUERY = 2;

/** The shortest query «За значенням» answers, in letters of its Comparison Key. */
const SHORTEST_MEANING_QUERY = 3;

/** The most Entries a group of results holds. */
const GROUP_LIMIT = 50;

/** How long one slice of building what Search reads runs before the app gets its turn, in milliseconds. */
const SLICE = 8;

/** After how many Entries a slice reads the clock again. */
const ENTRIES_BETWEEN_CLOCK_READS = 16;

/**
 * What Search found, each kind in its own group («Слова», «Виправлення»,
 * «Вислови», «Синоніми», «Поради»): exact matches first, then in the
 * Edition's alphabet by the text the Entry is shown by. A kind the Edition
 * turns off gives an empty group, and the place names leave the Idioms'
 * while `placeNames` is off.
 */
export interface SearchResults {
  /** The Words whose Lemma matches. */
  readonly words: readonly Word[];
  /** The Corrections whose non-standard form or any standard form matches, in the order of their non-standard forms. */
  readonly corrections: readonly Correction[];
  /** The Idioms whose expression matches. */
  readonly idioms: readonly Idiom[];
  /** The Synonym Rows whose dominant or any member matches, in the order of their dominants. */
  readonly synonymRows: readonly SynonymRow[];
  /** The Tips whose title matches. */
  readonly tips: readonly Tip[];
  /**
   * «За значенням»: the Words whose Definition contains the query and the
   * Synonym Rows that contain it, together: the whole word first, a match in
   * the primary Definition above a later one, the start of a Definition above
   * its inside, then in the Edition's alphabet by the Lemma or the dominant,
   * without those the groups above list already.
   */
  readonly byMeaning: readonly (Word | SynonymRow)[];
  /**
   * The reader's Own Words whose text matches, then from 3 letters those whose
   * meaning contains the query, each part in the Edition's alphabet. One found
   * makes the query no miss, so its text never goes to the backend as one.
   */
  readonly ownWords: readonly OwnWord[];
}

/**
 * Search («Пошук»): finds Entries by their visible text, over every
 * live Entry that is not Hidden, the Mix and the Rarity Range aside, so a
 * reader finds anything the app knows.
 */
export interface Search {
  /**
   * The Entries whose text, or any of its words, starts with the query, as
   * the Comparison Key reads both: from 2 letters, up to 50 a group; from 3
   * letters, «За значенням» as well. Nothing
   * while the Edition turns Search off. The Hidden Entries are read afresh on
   * every call, the Language Pack once per Patch (ADR 0090).
   */
  search(query: string): Promise<SearchResults>;
  /**
   * Whether Search answers the query: 2 letters of its Comparison Key at least,
   * while the Edition turns Search on. A query it answers with no Entry found
   * is «Нічого не знайдено» once it answers «За значенням» too; one it doesn't
   * answer, nothing yet.
   */
  answers(query: string): boolean;
  /**
   * Whether «За значенням» answers the query too: 3 letters of its Comparison
   * Key at least, while the Edition turns Search on. Below it, a query that
   * found nothing reads «Продовжуй вводити».
   */
  answersByMeaning(query: string): boolean;
  /**
   * The Word the Edition already has of the text, for the form of an Own Word:
   * a live one not Hidden whose Lemma reads the same. It asks this device
   * alone and counts as no search, so what the reader is writing goes nowhere.
   */
  wordOf(text: string): Promise<Word | undefined>;
  /**
   * Starts building what Search reads, in slices that let the app draw
   * between them, so the first query finds it ready, as when the Search
   * screen opens; nothing while the Edition turns Search off. A query asked
   * before it is ready waits for it, without blocking. A read that fails is
   * tried again by the next query.
   */
  prepare(): void;
}

const NOTHING: SearchResults = {
  words: [],
  corrections: [],
  idioms: [],
  synonymRows: [],
  tips: [],
  byMeaning: [],
  ownWords: [],
};

/** The texts Search reads of an Entry of each kind, the first the one it is shown and sorted by. */
const TEXTS: ByKind<readonly [string, ...string[]]> = {
  word: ({ lemma }) => [lemma],
  correction: ({ nonStandardForm, standardEquivalents }) => [
    nonStandardForm,
    ...standardEquivalents,
  ],
  idiom: ({ expression }) => [expression],
  synonymRow: ({ dominant, members }) => [dominant.text, ...members.map(({ text }) => text)],
  tip: ({ title }) => [title],
};

/** The texts «За значенням» reads of an Entry of each kind: a Word's Definitions, all of a Synonym Row, nothing of the rest. */
const MEANING_TEXTS: ByKind<readonly string[]> = {
  word: ({ primaryDefinition, extraDefinitions }) => [primaryDefinition, ...extraDefinitions],
  correction: () => [],
  idiom: () => [],
  synonymRow: ({ meaning, dominant, members }) => [
    meaning,
    dominant.text,
    ...members.flatMap(({ text, shadeNote }) => (shadeNote ? [text, shadeNote] : [text])),
  ],
  tip: () => [],
};

/** An Entry with the Comparison Keys of its texts. */
interface Keyed<Found extends Entry> {
  readonly entry: Found;
  readonly shown: string;
  readonly keys: readonly string[];
  /** The Comparison Keys of the texts «За значенням» reads. */
  readonly meaningKeys: readonly string[];
}

/** Whether a character of a Comparison Key ends a word: anything but a letter, a mark or the apostrophe inside a word. */
const breaksWord = (character: string, apostrophe: string | undefined) =>
  character !== apostrophe && !/[\p{L}\p{M}]/u.test(character);

/** Opens Search over the Language Pack and the user's Hidden Entries. */
export function createSearch({
  content,
  edition,
  comparison,
  userState,
  ownWords,
  turns,
}: {
  content: Pick<ContentReadPort, 'listWords' | 'getEntries' | 'listIds'>;
  edition: Pick<Edition, 'isFeatureEnabled'> & {
    readonly languageTraits: Pick<LanguageTraits, 'sortLocale' | 'latinKeys'>;
  };
  /** The Edition's text comparison, built once by the composition. */
  comparison: TextComparison;
  userState: Pick<UserState, 'list'>;
  /** The reader's Own Words; without them, as in tests of other features, none is found. */
  ownWords?: Pick<OwnWords, 'list'>;
  /**
   * The clock a slice of building is timed by, and the pause that gives the
   * app its turn between slices, as a timer of 0 ms does; without them, as in
   * tools and tests of other features, it builds in one piece.
   */
  turns?: { readonly clock: Pick<Clock, 'now'>; readonly pause: () => Promise<void> } | undefined;
}): Search {
  const keyOf = (text: string) => comparison.key(text, 'searchQuery');
  /**
   * Whether the text, as its Comparison Key, or any of its words starts with
   * the query's key; a word starts after a space, a quote, a bracket or a hyphen.
   */
  const matches = (key: string, query: string) => {
    for (let index = key.indexOf(query); index !== -1; index = key.indexOf(query, index + 1)) {
      if (index === 0 || breaksWord(key.charAt(index - 1), comparison.apostrophe)) return true;
    }
    return false;
  };
  /**
   * How close the query stands in a «За значенням» text: 0 as a whole word,
   * 1 at a word's start, 2 inside a word.
   */
  const closeness = (key: string, query: string) => {
    let best = 2;
    for (let index = key.indexOf(query); index !== -1; index = key.indexOf(query, index + 1)) {
      const starts = index === 0 || breaksWord(key.charAt(index - 1), comparison.apostrophe);
      if (!starts) continue;
      const end = index + query.length;
      if (end === key.length || breaksWord(key.charAt(end), comparison.apostrophe)) return 0;
      best = 1;
    }
    return best;
  };
  /**
   * How well a query matches an Entry's meaning texts, the best of them: the
   * closeness first, then a match in the first text (a Word's primary
   * Definition) above one in a later text, then one at the start of a text
   * above one inside it. Each part is 0 for the better and higher for the worse.
   */
  interface MeaningRank {
    readonly closeness: number;
    readonly later: number;
    readonly inside: number;
  }
  const byMeaningRank = (a: MeaningRank, b: MeaningRank) =>
    a.closeness - b.closeness || a.later - b.later || a.inside - b.inside;
  const meaningRank = (keys: readonly string[], query: string) =>
    keys
      .map((key, index) => ({ key, index }))
      .filter(({ key }) => key.includes(query))
      .map(({ key, index }) => ({
        closeness: closeness(key, query),
        later: index === 0 ? 0 : 1,
        inside: key.startsWith(query) ? 0 : 1,
      }))
      .reduce((best, rank) => (byMeaningRank(rank, best) < 0 ? rank : best), {
        closeness: 3,
        later: 2,
        inside: 2,
      });
  const collator = new Intl.Collator(edition.languageTraits.sortLocale);
  const { latinKeys } = edition.languageTraits;
  /** The query as typed on the Edition's own keyboard layout, read through its Latin keys; none without them. */
  const inOwnLayout = (query: string) => {
    if (latinKeys === undefined) return undefined;
    const typed = Array.from(query.toLowerCase(), (key) => latinKeys[key] ?? key).join('');
    return typed === query.toLowerCase() ? undefined : typed;
  };

  /** When the slice that runs started, in milliseconds; every kind's building shares it. */
  let sliceStarted = turns?.clock.now().getTime() ?? 0;
  /** Gives the app its turn once the slice that runs has taken `SLICE`. */
  async function takeTurns(): Promise<void> {
    if (turns === undefined || turns.clock.now().getTime() - sliceStarted < SLICE) return;
    await turns.pause();
    sliceStarted = turns.clock.now().getTime();
  }
  /** The Entries with the Comparison Keys of their texts, built in slices. */
  async function keyedOf<Found extends Entry>(
    entries: readonly Found[],
  ): Promise<readonly Keyed<Found>[]> {
    const keyed: Keyed<Found>[] = [];
    for (const entry of entries) {
      if (keyed.length % ENTRIES_BETWEEN_CLOCK_READS === 0) await takeTurns();
      const texts = byKind(entry, TEXTS);
      keyed.push({
        entry,
        shown: texts[0],
        keys: texts.map(keyOf),
        meaningKeys: byKind(entry, MEANING_TEXTS).map(keyOf),
      });
    }
    return keyed;
  }

  /** Reads the live Entries once, with their texts. Comparison Keys; a read that fails is tried again. */
  const readKeyedOnce = <Found extends Entry>(read: () => Promise<readonly Found[]>) => {
    let keyed: Promise<readonly Keyed<Found>[]> | undefined;
    return () =>
      (keyed ??= read()
        .then(keyedOf)
        .catch((error: unknown) => {
          keyed = undefined;
          throw error;
        }));
  };
  /** The live Entries of a kind other than the Word, read by their ids. */
  const entriesOf =
    <Kind extends MixKind>(kind: Kind) =>
    async () =>
      (await content.getEntries(await content.listIds(kind))).filter(
        (entry): entry is Extract<Entry, { kind: Kind }> => entry.kind === kind,
      );

  const words = readKeyedOnce(() => content.listWords());
  /** The other kinds, each read only while the Edition turns it on. */
  const others = {
    correction: readKeyedOnce(entriesOf('correction')),
    idiom: readKeyedOnce(entriesOf('idiom')),
    synonymRow: readKeyedOnce(entriesOf('synonymRow')),
    tip: readKeyedOnce(entriesOf('tip')),
  } satisfies Record<MixKind, unknown>;

  /** The Own Words the query finds, those by their text first. */
  function ownWordsOf(query: string): readonly OwnWord[] {
    const wanted = keyOf(query);
    const byText = (a: OwnWord, b: OwnWord) => collator.compare(a.text, b.text);
    const list = ownWords?.list ?? [];
    const named = list.filter(({ text }) => matches(keyOf(text), wanted));
    const meant = answersByMeaning(query)
      ? list.filter((word) => !named.includes(word) && keyOf(word.meaning).includes(wanted))
      : [];
    return [...named.sort(byText), ...meant.sort(byText)].slice(0, GROUP_LIMIT);
  }
  const ofKind = <Found extends Entry>(
    kind: MixKind,
    read: () => Promise<readonly Keyed<Found>[]>,
  ) => (edition.isFeatureEnabled(featureOfKind(kind)) ? read() : Promise.resolve([]));
  /** Every kind the Edition turns on, built. */
  const everyKind = () =>
    Promise.all([
      words(),
      ofKind('correction', others.correction),
      ofKind('idiom', others.idiom),
      ofKind('synonymRow', others.synonymRow),
      ofKind('tip', others.tip),
    ]);

  const answersFrom = (shortest: number) => (query: string) =>
    edition.isFeatureEnabled('search') && Array.from(keyOf(query)).length >= shortest;
  const answers = answersFrom(SHORTEST_QUERY);
  const answersByMeaning = answersFrom(SHORTEST_MEANING_QUERY);

  /** Finds the Entries of the query as it is typed. */
  async function find(query: string): Promise<SearchResults> {
    if (!answers(query)) return NOTHING;
    const wanted = keyOf(query);
    const exact = ({ keys }: Keyed<Entry>) => (keys.includes(wanted) ? 0 : 1);
    const group = <Found extends Entry>(
      keyed: readonly Keyed<Found>[],
      hidden: ReadonlyMap<string, string>,
    ) =>
      keyed
        .filter(
          ({ entry, keys }) =>
            !hidden.has(entry.id) &&
            entryOn(edition, entry) &&
            keys.some((key) => matches(key, wanted)),
        )
        .sort((a, b) => exact(a) - exact(b) || collator.compare(a.shown, b.shown))
        .slice(0, GROUP_LIMIT)
        .map(({ entry }) => entry);
    /** Leaves out the Hidden Entries and those a kind's group lists already, so each Entry shows once. */
    const byMeaning = <Found extends Entry>(
      keyed: readonly Keyed<Found>[],
      hidden: ReadonlyMap<string, string>,
      listed: ReadonlySet<string>,
    ) =>
      !answersByMeaning(query)
        ? []
        : keyed
            .filter(
              ({ entry, meaningKeys }) =>
                !hidden.has(entry.id) &&
                !listed.has(entry.id) &&
                meaningKeys.some((key) => key.includes(wanted)),
            )
            .map((keyed) => ({ keyed, rank: meaningRank(keyed.meaningKeys, wanted) }))
            .sort(
              (a, b) =>
                byMeaningRank(a.rank, b.rank) || collator.compare(a.keyed.shown, b.keyed.shown),
            )
            .map(({ keyed }) => keyed)
            .slice(0, GROUP_LIMIT)
            .map(({ entry }) => entry);

    const [hidden, [wordsFound, corrections, idioms, synonymRows, tips]] = await Promise.all([
      userState.list(userStateRecords.hiddenEntries),
      everyKind(),
    ]);
    const groups = {
      words: group(wordsFound, hidden),
      corrections: group(corrections, hidden),
      idioms: group(idioms, hidden),
      synonymRows: group(synonymRows, hidden),
      tips: group(tips, hidden),
    };
    const listed = new Set([...groups.words, ...groups.synonymRows].map(({ id }) => id));
    return {
      ...groups,
      byMeaning: byMeaning<Word | SynonymRow>([...wordsFound, ...synonymRows], hidden, listed),
      ownWords: ownWordsOf(query),
    };
  }

  return {
    answers,
    answersByMeaning,
    async wordOf(text) {
      const wanted = keyOf(text);
      if (wanted === '') return undefined;
      const [hidden, live] = await Promise.all([
        userState.list(userStateRecords.hiddenEntries),
        words(),
      ]);
      return live.find(({ entry, keys }) => keys.includes(wanted) && !hidden.has(entry.id))?.entry;
    },
    prepare() {
      // A read that fails is tried again by the next query, which answers its failure.
      if (edition.isFeatureEnabled('search')) everyKind().catch(() => undefined);
    },
    async search(query) {
      const results = await find(query);
      if (found(results) > 0) return results;
      // Typed with the keyboard on the Latin layout, «j,hex» is «обруч» (app pass 06.12).
      const typed = inOwnLayout(query);
      return typed === undefined ? results : find(typed);
    },
  };
}

/** How many things the results hold. */
function found(results: SearchResults): number {
  return (
    results.words.length +
    results.corrections.length +
    results.idioms.length +
    results.synonymRows.length +
    results.tips.length +
    results.byMeaning.length +
    results.ownWords.length
  );
}

/**
 * Search that tells Analytics of each query that found nothing where the
 * screen reads «Нічого не знайдено» (spec #1709): one «За значенням» answers
 * too, never one the screen still asks to keep typing. Only the query's
 * length goes, never its text.
 */
export function withNoResultEvent(search: Search, analytics: Pick<Analytics, 'track'>): Search {
  return {
    answers: (query) => search.answers(query),
    answersByMeaning: (query) => search.answersByMeaning(query),
    wordOf: (text) => search.wordOf(text),
    prepare: () => {
      search.prepare();
    },
    async search(query) {
      const results = await search.search(query);
      if (search.answersByMeaning(query) && found(results) === 0)
        await analytics
          .track('searchNoResult', { queryLength: Array.from(query.trim()).length })
          .catch(() => undefined);
      return results;
    },
  };
}

/**
 * Search that sends the backend each query that found nothing where
 * `searchNoResult` goes, so the Власник sees the Words readers look for and
 * don't find (#2494): only one word of the Edition's letters (`searchWordOf`),
 * once per word in this run, and only while the reader shares statistics.
 * The request carries the Edition and the query alone, no Session and
 * nothing else of the reader. Search never waits for it, and a send that
 * fails is dropped, not retried.
 */
export function withNotFoundQuery(
  search: Search,
  {
    edition,
    backend,
    userState,
    consent,
  }: {
    edition: Pick<Edition, 'id' | 'locale' | 'languageTraits'>;
    backend: Pick<Backend, 'counters'>;
    userState: Pick<UserState, 'read'>;
    consent: StatisticsConsent | undefined;
  },
): Search {
  const sent = new Set<string>();
  const send = async (query: string) => {
    const word = searchWordOf(edition, query);
    if (word === undefined || sent.has(word)) return;
    if (!(await sharesStatistics(userState, consent)) || sent.has(word)) return;
    sent.add(word);
    await answerOf(backend.counters.searchNotFound({ editionId: edition.id, query: query.trim() }));
  };
  return {
    answers: (query) => search.answers(query),
    answersByMeaning: (query) => search.answersByMeaning(query),
    wordOf: (text) => search.wordOf(text),
    prepare: () => {
      search.prepare();
    },
    async search(query) {
      const results = await search.search(query);
      if (search.answersByMeaning(query) && found(results) === 0)
        void send(query).catch(() => undefined);
      return results;
    },
  };
}
