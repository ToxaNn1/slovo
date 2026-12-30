import type {
  Category,
  Correction,
  Entry,
  EntryKind,
  RarityRange,
  SynonymRow,
  Tip,
  Word,
} from '@slovo/contracts';

import type { Edition } from '../edition/edition';
import {
  ENTRY_KINDS,
  featureOfKind,
  tableOfKinds,
  tableOfMixKinds,
  type CategoryKind,
  type EntryOfKind,
  type KindNames,
  type MixKind,
  type MixKindName,
  type ShownKind,
} from './entry-kinds';
import { entryOn, kindShown, type KindsInMix, type MixState } from './mix';
import {
  EVERY_RARITY,
  holdsEveryRarity,
  rarityRangeOfKind,
  withinRarityRange,
} from './rarity-range';
import type { ContentReadPort } from '../ports';
import type { TextComparison } from '../text/text-comparison';

export type { ShownKind } from './entry-kinds';

/**
 * An Entry of a kind every screen shows: every kind but the Synonym Row and
 * the Tip, which only the Feed, the lists and the Entry screen a list opens
 * show yet (spec #730). `get` and `getMany` leave them out, as if the
 * Language Pack didn't have them, so no other screen is handed one.
 */
export type ShownEntry = EntryOfKind<ShownKind>;

const isShown = (entry: Entry): entry is ShownEntry => ENTRY_KINDS[entry.kind].shown;

/** An Entry of a kind the Game may ask about: one the screens show, a Synonym Row or a Tip (spec #730). */
export type AskableEntry = ShownEntry | SynonymRow | Tip;

/** The kind of an Entry the Game may ask about. */
export type AskableKind = AskableEntry['kind'];

/** The ids of Entries, each kind in its own list, under the kind's name as a whole. */
export type EntryIds = {
  readonly [Kind in EntryKind as KindNames[Kind]]: readonly string[];
};

/**
 * Why no Entry of a kind is eligible, whatever the Language Pack holds: the
 * user took the kind as a whole (Corrections, Idioms, Synonym Rows, Tips) out of the Mix. Names
 * the kind as the Edition strings do.
 */
export type KindRefusal = `${MixKindName}-out-of-mix`;

/** The eligible Entries of one kind, or why the kind, as a whole, is not eligible. */
export type EligibleOfKind<E extends AskableEntry = ShownEntry> =
  | {
      readonly entries: readonly E[];
      /**
       * Every live Entry of each kind asked for, a list per kind, the ones the
       * reader's choices leave out too, each list the same one until a Patch:
       * what a Game Mode checks its options against (see `RoundInput`).
       */
      readonly live?: LiveEntries;
    }
  | { readonly refusal: KindRefusal };

/** The live Entries of some kinds, a list per kind. */
export type LiveEntries = readonly (readonly AskableEntry[])[];

/**
 * The Entries of the Language Pack as this Edition and this user may see
 * them. It is the only module that decides which Entries are eligible, so
 * the Feed, the Cycle, the Word of the Day and the card builders never check
 * Retired, a Feature Switch or the Mix themselves. An eligible Entry is live
 * (not Retired), of a kind the Edition turns on and no remote Feature Switch
 * turns off, in the user's Mix, within the Rarity Range (an Entry of any
 * kind whose rarity is in it, or one of a kind but Words whose rarity is not
 * written yet) and not Hidden (ADR 0156, 0217).
 */
export interface Entries {
  /**
   * The ids of the eligible Entries: the live Words of the Categories in the
   * Mix within the Rarity Range, Category by Category in the Language
   * Pack's order, and the live Corrections, Idioms, Synonym Rows and Tips
   * within it or with no rarity yet, each kind when the Edition turns it on
   * and it is in the Mix, each in the
   * Language Pack's stable order, leaving out every Hidden Entry. The Mix and
   * the Hidden Entries are read afresh on every call, the ids of the live
   * Entries from the Language Pack once per Patch: a Patch makes new Entries.
   */
  eligible(): Promise<EntryIds>;
  /**
   * The Words that would be eligible in a Rarity Range of every rarity: the
   * live Words of the Categories in the Mix that are not Hidden, whatever the
   * Rarity Range, in the order `eligible` gives Words, for the Rarity Test
   * that sets the range. Read afresh on every call, as `eligible` reads.
   */
  eligibleWordsOfAnyRarity(): Promise<readonly Word[]>;
  /**
   * The Words within the Rarity Range, the Mix and the Hidden Entries
   * aside: every live Word in it, in the Language Pack's order, which the
   * Daily Crossword picks from, so readers in one Rarity Range get the same
   * puzzle (ADR 0156). Read afresh on every call, as `eligible` reads.
   */
  wordsInRarityRange(): Promise<readonly Word[]>;
  /**
   * Every live Word of the Language Pack, in its order, the Mix, the Rarity
   * Range and the Hidden Entries aside: the Words the Vocabulary Size Test
   * counts. Read from the Language Pack once per Patch.
   */
  liveWords(): Promise<readonly Word[]>;
  /**
   * Every live Correction that is not Hidden, in the Language Pack's order,
   * the Mix aside, for the Correction Types rail. Read afresh on
   * every call, as `eligible` reads.
   */
  liveCorrections(): Promise<readonly Correction[]>;
  /**
   * The eligible Entries of one kind themselves, in the order `eligible` gives
   * their ids, for a feature that weighs them all at once, such as the Game;
   * or, for Corrections or Idioms out of the Mix, whether or not the Edition
   * turns them on, why none are. Read afresh on every call, as `eligible`
   * reads, but for the live Entries themselves, which are read from the
   * Language Pack once. With `alsoOf`, the eligible Entries of those
   * kinds follow, none of a kind out of the Mix, and only `kind` can refuse;
   * they may be Synonym Rows or Tips, which the Game asks about.
   */
  eligibleOfKind<Also extends AskableKind = never>(
    kind: ShownKind,
    alsoOf?: readonly Also[],
  ): Promise<EligibleOfKind<Extract<AskableEntry, { kind: ShownKind | Also }>>>;
  /**
   * The eligible Entries among the ids, by the rule `eligible` applies, told at
   * once: of the Entries `getManyOfAnyKind` has read, as it has every Entry of
   * a list the user keeps. An id not read is left out.
   */
  eligibleAmong(ids: readonly string[]): readonly AskableEntry[];
  /**
   * What `eligibleOfKind` gives, told at once, each kind in the Language
   * Pack's order; nothing while the live Entries of a kind asked for are not
   * read yet, as in the first moments after a launch.
   */
  eligibleOfKindNow(
    kind: ShownKind,
    alsoOf?: readonly AskableKind[],
  ): EligibleOfKind<AskableEntry> | undefined;
  /**
   * Any Entry by id, eligible or not: a Retired one, or a Correction or an
   * Idiom when the Edition turns its kind off. So the Entries the user keeps
   * stay reachable. A Synonym Row or a Tip reads as missing.
   */
  get(id: string): Promise<ShownEntry | undefined>;
  /**
   * A Synonym Row or a Tip by id, eligible or not, for its card on the Feed
   * and the Entry screen a list opens (spec #730). An Entry of another kind
   * reads as missing.
   */
  getSynonymRowOrTip(id: string): Promise<SynonymRow | Tip | undefined>;
  /**
   * Any Entries by id, as `get` gives each, read together in one read of the
   * Language Pack, whatever their kinds. An id the Language Pack doesn't have
   * is not in the map.
   */
  getMany(ids: readonly string[]): Promise<ReadonlyMap<string, ShownEntry>>;
  /**
   * Any Entries by id, as `getMany` reads them, Synonym Rows and Tips too: the
   * lists that keep an Entry (Favorites, Collections, History) list every
   * kind (spec #730).
   */
  getManyOfAnyKind(ids: readonly string[]): Promise<ReadonlyMap<string, AskableEntry>>;
  /**
   * The Entry the reader chose by hand, of any kind, whatever the Mix and the
   * Rarity Range: nothing only once it is retired or hidden, once the Edition
   * turns its kind off, or for an id the Language Pack doesn't have.
   */
  getChosen(id: string): Promise<AskableEntry | undefined>;
  /**
   * Every Category of the Language Pack, with its display name, in its order,
   * read once per Patch: a Patch makes new Entries (ADR 0090).
   */
  categories(): Promise<readonly Category[]>;
  /** Every Category of Corrections of the Language Pack, as `categories` gives the Words'. */
  correctionCategories(): Promise<readonly Category[]>;
  /**
   * The Categories of the kind's list with a live Entry, in the Language Pack's
   * order: those the Mix and the Dashboard offer and count. A Category whose
   * Entries are all Retired is left out, though `categories` still names it.
   */
  categoriesWithEntries(kind: CategoryKind): Promise<readonly Category[]>;
  /**
   * The live Entries of one Category of the kind's list, the Words' or the
   * Corrections', in the Language Pack's order: a Retired one left out, the
   * Mix, the Rarity Range and the Feature Switches aside, for the Category
   * screens. None for a Category the list doesn't have. Read from the
   * Language Pack once per Category; nothing becomes Seen.
   */
  ofCategory<Kind extends CategoryKind>(
    of: Kind,
    categoryId: string,
  ): Promise<readonly EntryOfKind<Kind>[]>;
  /**
   * The Corrections the Word is the standard form for that `eligible` holds,
   * in the order the Word links them: none when the Edition turns Corrections
   * off or the user took Corrections out of the Mix, and a Correction missing
   * from the Language Pack, a Retired one, a Hidden one and one of a Category
   * of Corrections out of the Mix skipped, by the one rule `eligible` applies,
   * so a Hidden Entry is never reached through a Word card. Read
   * afresh on every call.
   */
  linkedCorrections(word: Word): Promise<Correction[]>;
  /**
   * The first live Synonym Row that is not Hidden, in the Language Pack's
   * stable order, that links the live Word as a member, or none when no such
   * row does, the Edition turns Synonym Rows off or the reader keeps them out
   * of the Mix. Derived from the rows: nothing on the Word names it.
   */
  linkingSynonymRow(word: Word): Promise<SynonymRow | undefined>;
  /**
   * The id of the one live Word whose whole Lemma the text is, whatever its
   * case, Stress marks and apostrophe, even a Hidden one or one out of the
   * Mix; none when no live Word has it, or when several do, as the text
   * can't tell homonyms apart. The Lemmas are read from the Language Pack
   * once per Patch.
   */
  wordIdOfLemma(text: string): Promise<string | undefined>;
  /**
   * The ids of the live Words that link any of the Entries of the ids: a
   * Correction a Word is the standard form for, a Synonym Row a Word is a
   * member of. So a change in which of them are eligible names the Words
   * whose cards it touches, and no other Word is read for it. An id of
   * another kind, or one the Language Pack doesn't have, links no Word.
   */
  wordsLinking(ids: readonly string[]): Promise<ReadonlySet<string>>;
}

/**
 * The reader's choices that decide which Entries are eligible, as the Mix,
 * the Rarity Range and the Hidden Entries hold them now: the Entries read
 * them on every call and keep none, so a change is eligible at once.
 */
export interface EligibilityChoices {
  /** The Mix as it stands, or `everything-in`: every Category and every kind in it. */
  mix():
    | Pick<MixState, 'categoryIds' | 'subcategoriesOut' | 'correctionCategories' | 'kinds'>
    | 'everything-in';
  /** The Rarity Range in force. */
  rarityRange(): RarityRange;
  /** Whether the Entry is Hidden. */
  isHidden(entryId: string): boolean;
}

/**
 * Everything in: every Category and every kind in the Mix, in a Rarity
 * Range of every rarity, no Entry Hidden, for the tools and screens that only read
 * the Language Pack.
 */
export const EVERYTHING_IN: EligibilityChoices = {
  mix: () => 'everything-in',
  rarityRange: () => EVERY_RARITY,
  isHidden: () => false,
};

/** The Mix as the Entries read it. */
type MixChoice = ReturnType<EligibilityChoices['mix']>;

const ALL_KINDS_IN: KindsInMix = tableOfMixKinds(() => true);

/**
 * Reads once and keeps the result, as the Language Pack changes only by a
 * Patch, which makes new Entries (ADR 0090); a read that fails is tried again
 * on the next call.
 */
function readOnce<T>(read: () => Promise<T>): () => Promise<T> {
  let kept: Promise<T> | undefined;
  return () =>
    (kept ??= read().catch((error: unknown) => {
      kept = undefined;
      throw error;
    }));
}

/** What the Entries ask of the Edition. */
type EntriesEdition = Pick<Edition, 'isFeatureEnabled'>;

/**
 * The Entries over the Language Pack and the reader's choices, read live from
 * `choices`; `EVERYTHING_IN` for the tools and screens that only read the
 * Language Pack.
 */
export function createEntries({
  content,
  edition,
  comparison,
  choices,
}: {
  content: ContentReadPort;
  edition: EntriesEdition;
  /** Finds the Word of a Lemma. */
  comparison: Pick<TextComparison, 'key'>;
  choices: EligibilityChoices;
}): Entries {
  const categories = readOnce(() => content.listCategories());
  const correctionCategories = readOnce(() => content.listCorrectionCategories());

  /** The kinds in the Mix as a whole. */
  const kindsOf = (mix: MixChoice) => (mix === 'everything-in' ? ALL_KINDS_IN : mix.kinds);

  /** Whether the reader is shown the kind as a whole now, by the Mix's one rule. */
  const shownNow = (kind: MixKind) => kindShown(edition, kindsOf(choices.mix()), kind);

  /**
   * The ids of every live Entry of each kind, read once from the Language
   * Pack: every Game Mode's offer reads them again.
   */
  const listIds = tableOfKinds((kind) => readOnce(() => content.listIds(kind)));

  /**
   * How to read every live Entry of a kind from the Language Pack: the Words
   * at once, as the Game's Distractors need them all, the other kinds by
   * their ids.
   */
  const readLive: Readonly<Record<EntryKind, () => Promise<readonly Entry[]>>> = {
    ...tableOfKinds((kind) => async () => content.getEntries(await listIds[kind]())),
    word: () => content.listWords(),
  };

  /** The Entries of the ids the screens show, read together. */
  const readShown = async (ids: readonly string[]) =>
    (await content.getEntries(ids)).filter(isShown);

  /**
   * The live Entries of each kind by id, read once per Patch: a Patch makes new
   * Entries. A read that fails is tried again on the next call.
   */
  const live = tableOfKinds((kind) =>
    readOnce(async () => new Map((await readLive[kind]()).map((entry) => [entry.id, entry]))),
  );

  /** The lists `liveList` has read, for what is told at once. */
  const listed = new Map<EntryKind, readonly Entry[]>();

  /** The same live Entries as a list, the same list until a Patch. */
  const liveList = tableOfKinds((kind) =>
    readOnce(async () => {
      const list = [...(await live[kind]()).values()];
      listed.set(kind, list);
      return list;
    }),
  );

  /** The Entries `getManyOfAnyKind` has read, by id, for what is told at once. */
  const met = new Map<string, AskableEntry>();

  /** The live Word of each Lemma by its Comparison Key, nothing for one several Words share. */
  const wordIdsByLemma = readOnce(async () => {
    const ids = new Map<string, string | undefined>();
    for (const { id, lemma } of await content.listLemmas()) {
      const key = comparison.key(lemma, 'typedAnswer');
      ids.set(key, ids.has(key) ? undefined : id);
    }
    return ids;
  });

  /** The ids of the live Entries of each Category of a kind with Categories, each read once. */
  const idsByCategory = new Map<string, () => Promise<readonly string[]>>();
  function idsOfCategory(kind: CategoryKind, categoryId: string): Promise<readonly string[]> {
    const key = `${kind} ${categoryId}`;
    let read = idsByCategory.get(key);
    if (read === undefined) {
      read = readOnce(() => content.listIds(kind, categoryId));
      idsByCategory.set(key, read);
    }
    return read();
  }

  /**
   * The live Entries of the kind in the Categories, one query per Category
   * the first time, Category by Category in the Categories' order (the Words'
   * of the Mix, or the Corrections' under Corrections as a whole),
   * or every live Entry of the kind without a Mix.
   */
  async function idsInCategories(
    kind: CategoryKind,
    categoryIds: readonly string[] | undefined,
  ): Promise<readonly string[]> {
    if (categoryIds === undefined) return listIds[kind]();
    const ids = await Promise.all(categoryIds.map((categoryId) => idsOfCategory(kind, categoryId)));
    return ids.flat();
  }

  /**
   * Whether the Entry is within the Rarity Range of its kind, or its rarity
   * is not written yet.
   */
  const rarityIn = ({ rarity }: Entry, range: RarityRange) =>
    rarity === undefined || withinRarityRange(rarity, range);

  /** The live Word of the id when it is within the Rarity Range. */
  const wordWithinRange = (words: ReadonlyMap<string, Entry>, id: string, range: RarityRange) => {
    const word = words.get(id);
    return word?.kind === 'word' && withinRarityRange(word.rarity, range) ? word : undefined;
  };

  /**
   * The live Entries of the kind among the ids within the Rarity Range: a
   * Word by its rarity, an Entry of another kind by its rarity, or always
   * while its rarity is not written yet (ADR 0217), a Correction within the
   * range as `rarityRangeOfKind` lifts it (ADR 0217); every one of them in a
   * range of every rarity, without reading the Entries.
   */
  async function inRarityRange(
    kind: EntryKind,
    ids: readonly string[],
  ): Promise<readonly string[]> {
    const range = rarityRangeOfKind(kind, choices.rarityRange());
    if (holdsEveryRarity(range)) return ids;
    const entries = await live[kind]();
    return ids.filter((id) => {
      const entry = entries.get(id);
      return entry !== undefined && rarityIn(entry, range);
    });
  }

  /** The ids of the Categories of the kind's list in the Mix; none named when every one is in. */
  const categoryIdsIn = (kind: CategoryKind, mix: MixChoice) => {
    if (mix === 'everything-in') return undefined;
    return kind === 'word' ? mix.categoryIds : mix.correctionCategories.categoryIds;
  };

  /**
   * The ids of the eligible Corrections, the one rule `eligible` and the links
   * from a Word share: none while the kind is out of the Mix, else the live
   * Corrections of the Categories of Corrections in the Mix within the
   * Rarity Range, in the Language Pack's order, leaving out every Hidden one.
   */
  async function eligibleCorrectionIds(mix: MixChoice): Promise<readonly string[]> {
    if (!kindShown(edition, kindsOf(mix), 'correction')) return [];
    const inCategories = await idsInCategories('correction', categoryIdsIn('correction', mix));
    const ids = await inRarityRange('correction', inCategories);
    return ids.filter((id) => !choices.isHidden(id));
  }

  /**
   * The ids among the Idioms' that the Edition in effect turns on: every one
   * while `placeNames` is in effect, else those that are not a place name.
   */
  async function idiomsOn(ids: readonly string[]): Promise<readonly string[]> {
    if (edition.isFeatureEnabled('placeNames')) return ids;
    const idioms = await live.idiom();
    return ids.filter((id) => {
      const idiom = idioms.get(id);
      return idiom !== undefined && entryOn(edition, idiom);
    });
  }

  /** Whether the Word's Subcategory is in the Mix; a Word without one follows its Category. */
  const subcategoryIn = (mix: Exclude<MixChoice, 'everything-in'>, word: Word) =>
    word.subcategoryId === undefined ||
    mix.subcategoriesOut[word.categoryId]?.includes(word.subcategoryId) !== true;

  /**
   * The live Words the Mix lets in, whatever their rarity: those of its
   * Categories but the ones of a Subcategory taken out (ADR 0239). A Word
   * without a Subcategory follows its Category. The Words are read only while
   * a Subcategory is out.
   */
  async function wordIdsIn(mix: MixChoice): Promise<readonly string[]> {
    const ids = await idsInCategories('word', categoryIdsIn('word', mix));
    if (mix === 'everything-in' || Object.keys(mix.subcategoriesOut).length === 0) return ids;
    const words = await live.word();
    return ids.filter((id) => {
      const word = words.get(id);
      return word?.kind !== 'word' || subcategoryIn(mix, word);
    });
  }

  async function eligible(): Promise<EntryIds> {
    const mix = choices.mix();
    const kinds = kindsOf(mix);
    const ofKind = async (kind: MixKind) =>
      kindShown(edition, kinds, kind) ? inRarityRange(kind, await listIds[kind]()) : [];
    const [words, corrections, idioms, synonymRows, tips] = await Promise.all([
      wordIdsIn(mix).then((ids) => inRarityRange('word', ids)),
      eligibleCorrectionIds(mix),
      ofKind('idiom').then(idiomsOn),
      ofKind('synonymRow'),
      ofKind('tip'),
    ]);
    const shown = (id: string) => !choices.isHidden(id);
    return {
      words: words.filter(shown),
      corrections,
      idioms: idioms.filter(shown),
      synonymRows: synonymRows.filter(shown),
      tips: tips.filter(shown),
    };
  }

  /** Whether the Entry may be shown at all, whatever the Mix and the Rarity Range. */
  const isShowable = (entry: Entry): boolean =>
    !entry.retired && !choices.isHidden(entry.id) && entryOn(edition, entry);

  /** Whether `eligible` holds the Entry now, told from the Entry itself. */
  function isEligible(entry: Entry): boolean {
    if (!isShowable(entry)) return false;
    const mix = choices.mix();
    if (entry.kind !== 'word' && !kindShown(edition, kindsOf(mix), entry.kind)) return false;
    if (!rarityIn(entry, rarityRangeOfKind(entry.kind, choices.rarityRange()))) return false;
    if (mix === 'everything-in' || (entry.kind !== 'word' && entry.kind !== 'correction')) {
      return true;
    }
    if (categoryIdsIn(entry.kind, mix)?.includes(entry.categoryId) === false) return false;
    return entry.kind !== 'word' || subcategoryIn(mix, entry);
  }

  /** Why no Entry of the kind is eligible, when the reader took it out of the Mix. */
  const refusalOf = (kind: ShownKind): { readonly refusal: KindRefusal } | undefined =>
    kind !== 'word' && !kindsOf(choices.mix())[kind]
      ? { refusal: `${featureOfKind(kind)}-out-of-mix` }
      : undefined;

  function eligibleOfKindNow(
    kind: ShownKind,
    alsoOf: readonly AskableKind[] = [],
  ): EligibleOfKind<AskableEntry> | undefined {
    const refused = refusalOf(kind);
    if (refused !== undefined) return refused;
    const lists: (readonly AskableEntry[])[] = [];
    for (const each of [kind, ...alsoOf]) {
      const list = listed.get(each);
      if (list === undefined) return undefined;
      lists.push(list);
    }
    return { live: lists, entries: lists.flat().filter(isEligible) };
  }

  /** The ids of the eligible Entries of the kind, under the kind's name. */
  const idsOfKind = (kind: AskableKind, ids: EntryIds) => ids[ENTRY_KINDS[kind].name];

  async function eligibleOfKind<Also extends AskableKind = never>(
    kind: ShownKind,
    alsoOf: readonly Also[] = [],
  ): Promise<EligibleOfKind<Extract<AskableEntry, { kind: ShownKind | Also }>>> {
    const refused = refusalOf(kind);
    if (refused !== undefined) return refused;
    const kinds: readonly AskableKind[] = [kind, ...alsoOf];
    const asked = (
      entry: Entry | undefined,
    ): entry is Extract<AskableEntry, { kind: ShownKind | Also }> =>
      entry !== undefined && kinds.includes(entry.kind);
    const [ids, ...entries] = await Promise.all([eligible(), ...kinds.map((each) => live[each]())]);
    return {
      live: await Promise.all(kinds.map((each) => liveList[each]())),
      entries: kinds.flatMap((each, index) =>
        idsOfKind(each, ids).flatMap((id) => {
          const entry = entries[index]?.get(id);
          return asked(entry) ? [entry] : [];
        }),
      ),
    };
  }

  async function eligibleWordsOfAnyRarity(): Promise<readonly Word[]> {
    const [words, ids] = await Promise.all([live.word(), wordIdsIn(choices.mix())]);
    return ids.flatMap((id) => {
      const entry = words.get(id);
      return entry?.kind === 'word' && !choices.isHidden(id) ? [entry] : [];
    });
  }

  async function wordsInRarityRange(): Promise<readonly Word[]> {
    const range = choices.rarityRange();
    const [words, ids] = await Promise.all([live.word(), listIds.word()]);
    return ids.flatMap((id) => {
      const word = wordWithinRange(words, id, range);
      return word === undefined ? [] : [word];
    });
  }

  async function liveWords(): Promise<readonly Word[]> {
    const [words, ids] = await Promise.all([live.word(), listIds.word()]);
    return ids.flatMap((id) => {
      const entry = words.get(id);
      return entry?.kind === 'word' ? [entry] : [];
    });
  }

  async function ofCategory<Kind extends CategoryKind>(
    of: Kind,
    categoryId: string,
  ): Promise<readonly EntryOfKind<Kind>[]> {
    const [entries, ids] = await Promise.all([live[of](), idsOfCategory(of, categoryId)]);
    const ofKind = (entry: Entry | undefined): entry is EntryOfKind<Kind> => entry?.kind === of;
    return ids.flatMap((id) => {
      const entry = entries.get(id);
      return ofKind(entry) ? [entry] : [];
    });
  }

  async function categoriesWithEntries(kind: CategoryKind): Promise<readonly Category[]> {
    const all = await (kind === 'word' ? categories() : correctionCategories());
    // The Mix's own reads of the same ids, each made once.
    const ids = await Promise.all(all.map(({ id }) => idsOfCategory(kind, id)));
    return all.filter((_, at) => (ids[at]?.length ?? 0) > 0);
  }

  async function liveCorrections(): Promise<readonly Correction[]> {
    const [corrections, ids] = await Promise.all([live.correction(), listIds.correction()]);
    return ids.flatMap((id) => {
      const entry = corrections.get(id);
      return entry?.kind === 'correction' && !choices.isHidden(id) ? [entry] : [];
    });
  }

  return {
    eligible,
    eligibleWordsOfAnyRarity,
    wordsInRarityRange,
    liveWords,
    liveCorrections,
    ofCategory,
    eligibleOfKind,
    eligibleOfKindNow,
    eligibleAmong: (ids) =>
      ids.flatMap((id) => {
        const entry = met.get(id);
        return entry !== undefined && isEligible(entry) ? [entry] : [];
      }),
    async get(id) {
      return (await readShown([id]))[0];
    },
    async getSynonymRowOrTip(id) {
      const [entry] = await content.getEntries([id]);
      return entry !== undefined && !isShown(entry) ? entry : undefined;
    },
    async getMany(ids) {
      const unique = [...new Set(ids)];
      if (unique.length === 0) return new Map();
      return new Map((await readShown(unique)).map((entry) => [entry.id, entry]));
    },
    async getManyOfAnyKind(ids) {
      const unique = [...new Set(ids)];
      if (unique.length === 0) return new Map();
      const read = new Map((await content.getEntries(unique)).map((entry) => [entry.id, entry]));
      for (const [id, entry] of read) met.set(id, entry);
      return read;
    },
    async getChosen(id) {
      const [entry] = await content.getEntries([id]);
      return entry !== undefined && isShowable(entry) ? entry : undefined;
    },
    categories,
    correctionCategories,
    categoriesWithEntries,
    async linkedCorrections(word) {
      const eligibleIds = new Set(await eligibleCorrectionIds(choices.mix()));
      const linkedIds = word.correctionIds.filter((id) => eligibleIds.has(id));
      if (linkedIds.length === 0) return [];
      const linked = new Map(
        (await content.getEntries(linkedIds)).map((entry) => [entry.id, entry]),
      );
      return linkedIds.flatMap((id) => {
        const entry = linked.get(id);
        return entry?.kind === 'correction' ? [entry] : [];
      });
    },
    async linkingSynonymRow(word) {
      // Like a link to a Correction, none while the reader keeps Synonym Rows out of the Mix.
      if (!shownNow('synonymRow')) return undefined;
      const linking = await content.listLinkingSynonymRowIds(word.id);
      const first = linking.find((id) => !choices.isHidden(id));
      if (first === undefined) return undefined;
      const [row] = await content.getEntries([first]);
      return row?.kind === 'synonymRow' ? row : undefined;
    },
    async wordIdOfLemma(text) {
      return (await wordIdsByLemma()).get(comparison.key(text, 'typedAnswer'));
    },
    async wordsLinking(ids) {
      const linking = new Set<string>();
      if (ids.length === 0) return linking;
      const linked = new Set(ids);
      const [words, rowIds] = await Promise.all([live.word(), listIds.synonymRow()]);
      // Only the Synonym Rows are read: a Correction is linked from the Word.
      const liveRows = new Set(rowIds);
      const entries = await content.getEntries(ids.filter((id) => liveRows.has(id)));
      for (const word of words.values()) {
        if (word.kind === 'word' && word.correctionIds.some((id) => linked.has(id)))
          linking.add(word.id);
      }
      for (const entry of entries) {
        if (entry.kind !== 'synonymRow') continue;
        for (const { wordId } of entry.members) {
          if (wordId !== undefined && words.has(wordId)) linking.add(wordId);
        }
      }
      return linking;
    },
  };
}
