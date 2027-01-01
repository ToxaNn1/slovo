import {
  RaritySchema,
  WordSchema,
  type Aspect,
  type Example,
  type Gender,
  type PartOfSpeech,
  type Rarity,
  type Register,
  type Source,
  type WordInput,
} from '@slovo/contracts';
import type { EditionFolder } from '@slovo/language-pack/edition';

import {
  fetchGoroh,
  gorohUrl,
  isSynonymDictionary,
  matchingEtymologies,
  parseDefinitions,
  parseEtymologies,
  parseInflections,
  readSynonymArticles,
  type GorohEtymology,
  type GorohInflection,
  type GorohSynonymArticle,
} from './goroh';
import { errorMessage } from './error-message';
import { HRINCHENKO_SOURCE, hrinchenkoGrammar, type HrinchenkoIndex } from './hrinchenko';
import {
  draftIssues,
  runSourcing,
  type DraftContext,
  type KindDraft,
  type KindOutcome,
  type ParsedLine,
  type PipelineOptions,
  type SourcingKind,
  type SourcingResult,
} from './pipeline';
import { fetchGrac, type GracUsage } from './grac';
import type { PlugUsage } from './plug';
import type { DraftUsage, Flag, FlagKind } from './review-report';
import type { DictionaryArticle } from './article';
import { CATEGORY_PLACEHOLDER, rarityBand } from './lemma-candidates';
import { esumSigla, regionOfSigla, type SiglumPlace } from './regions';
import { SumDictionary, type SumAccess } from './sum';
import { parseSumDumpArticles, type SumArticle } from './sum-dump';
import { sumKey } from './sum-registry';
import { matchKey, readStress, unstressed, withoutHomonymIndexes } from './text';
import { crossReferenceTarget, filterWord, isCrossReference } from './word-filters';

export type SourcingOptions = PipelineOptions & {
  /**
   * The Lemmas to draft, one per line: `<lemma> <category id> <rarity>`, the
   * Category `?` when the writer assigns it after sourcing; `#` starts a comment.
   */
  readonly lemmaList: string;
  /** СУМ-11 on sum.in.ua or the Wayback Machine, asked only when the run says so: `off` by default. */
  readonly sumAccess?: SumAccess;
  /**
   * The `wordfreq` Zipf of a Lemma, 0 when absent: tells whether the Lemma a
   * cross-reference points at is common, and gives it its rarity.
   */
  readonly zipf?: (lemma: string) => number;
  /** Грінченко's articles: a basis for a Lemma no explanatory dictionary has (ADR 0196). */
  readonly hrinchenko?: HrinchenkoIndex;
  /** СУМ-11 read offline from the pinned tab file, asked before goroh's «Тлумачення» (ADR 0196). */
  readonly sumArticle?: SumArticle;
  /**
   * A verb's aspect by the headword list (dict_uk), asked only when no
   * dictionary article names it; `undefined` when the list leaves it open.
   */
  readonly aspectOf?: (lemma: string) => Aspect | undefined;
  /** ГРАК, asked once per drafted Lemma for its hits and lines (ADR 0196): `off` by default. */
  readonly grac?: 'on' | 'off';
  /** A Lemma's usage in the PluG index, read offline (ADR 0196). */
  readonly plug?: (lemma: string) => PlugUsage | undefined;
};

/**
 * Drafts Words for a list of Lemmas from goroh.pp.ua (its explanatory
 * dictionaries, inflection, synonym and etymological dictionaries), with
 * СУМ-11 on sum.in.ua or its Wayback Machine copies as a fallback for
 * Definitions when `sumAccess` asks for it, and writes them with a review
 * report to the `words` folder of the review folder. A Lemma whose only
 * article points at another is followed one step. Every field comes from a
 * source; what the sources leave open stays empty and is flagged for a human.
 */
export function sourceWords(options: SourcingOptions): Promise<SourcingResult> {
  return runSourcing(
    options.lemmaList,
    options,
    wordsKind({
      sumAccess: options.sumAccess ?? 'off',
      hrinchenko: options.hrinchenko ?? new Map(),
      zipf: options.zipf ?? (() => 0),
      sumArticle: options.sumArticle ?? (() => undefined),
      aspectOf: options.aspectOf ?? (() => undefined),
      grac: options.grac ?? 'off',
      plug: options.plug ?? (() => undefined),
    }),
  );
}

interface WordRequest {
  readonly lemma: string;
  /** The line's Category; `undefined` for `?`, which the writer assigns after sourcing. */
  readonly categoryId: string | undefined;
  readonly rarity: Rarity;
}

/** Words as a kind of the sourcing run. */
function wordsKind({
  sumAccess,
  hrinchenko,
  zipf,
  sumArticle,
  aspectOf,
  grac,
  plug,
}: {
  grac: 'on' | 'off';
  plug: (lemma: string) => PlugUsage | undefined;
  sumAccess: SumAccess;
  hrinchenko: HrinchenkoIndex;
  zipf: (lemma: string) => number;
  sumArticle: SumArticle;
  aspectOf: (lemma: string) => Aspect | undefined;
}): SourcingKind<WordRequest> {
  return {
    entryKind: 'word',
    folder: 'words',
    idPrefix: 'w_',
    parseLine: parseLemmaLine,
    start: (draftContext) => {
      const context: Context = {
        ...draftContext,
        sum: new SumDictionary(draftContext.client, sumAccess),
        hrinchenko,
        zipf,
        sumArticle,
        aspectOf,
        wordLemmas: new Set(
          draftContext.edition
            .entryTexts()
            .filter((entry) => entry.kind === 'word')
            .map((entry) => entry.text),
        ),
      };
      const usage = usageOf(context, grac, plug);
      return async (request) => {
        const drafted = await draftLemma(request, context);
        const outcome = { ...drafted, drafts: await Promise.all(drafted.drafts.map(usage)) };
        return request.categoryId === undefined ? withCategoryUnassigned(outcome) : outcome;
      };
    },
  };
}

/**
 * A draft with its Lemma's usage in ГРАК and PluG, and the evidence of its
 * rarity in its summary. ГРАК is asked once per Lemma, however many drafts
 * (homonyms) the Lemma has.
 */
function usageOf(
  context: Context,
  grac: 'on' | 'off',
  plug: (lemma: string) => PlugUsage | undefined,
): (draft: KindDraft) => Promise<KindDraft> {
  const asked = new Map<string, Promise<GracUsage | undefined>>();
  return async (draft) => {
    const lemma = draft.summary.text;
    let gracUsage: GracUsage | undefined;
    if (grac === 'on') {
      const pending = asked.get(lemma) ?? fetchGrac(context.client, lemma);
      asked.set(lemma, pending);
      gracUsage = await pending;
    }
    const plugUsage = plug(lemma);
    const rarity = RaritySchema.safeParse('rarity' in draft.entry ? draft.entry.rarity : undefined);
    const evidence = [
      ...(rarity.success ? [`rarity ${String(rarity.data)}`] : []),
      `Zipf ${context.zipf(lemma).toFixed(2)}`,
      ...(gracUsage === undefined ? [] : [`ГРАК ${String(gracUsage.hits)}`]),
    ].join(' · ');
    const usage: DraftUsage = {
      ...(gracUsage === undefined ? {} : { grac: gracUsage }),
      ...(plugUsage === undefined ? {} : { plug: plugUsage }),
    };
    return {
      ...draft,
      summary: { ...draft.summary, evidence },
      ...(gracUsage === undefined && plugUsage === undefined ? {} : { usage }),
    };
  };
}

/**
 * Every draft of an outcome flagged `category-unassigned`: its line left the
 * Category as `?`, so the draft has none and `content check` refuses it until
 * the writer assigns one.
 */
function withCategoryUnassigned(outcome: KindOutcome): KindOutcome {
  const flag: Flag = {
    kind: 'category-unassigned',
    message: 'The list left the Category as "?": assign one before `content check`',
  };
  return {
    ...outcome,
    drafts: outcome.drafts.map((draft) => ({ ...draft, flags: [...draft.flags, flag] })),
  };
}

/** Reads `<lemma> <category id> <rarity>`, the Category `?` when it is assigned after sourcing. */
function parseLemmaLine(content: string, edition: EditionFolder): ParsedLine<WordRequest> {
  const fields = content.split(/\s+/);
  const [lemma, categoryId, rarityText] = fields;
  if (
    fields.length !== 3 ||
    lemma === undefined ||
    categoryId === undefined ||
    rarityText === undefined
  ) {
    return { ok: false, text: undefined, errors: ['Expected "<lemma> <category id> <rarity>"'] };
  }
  const errors: string[] = [];
  if (lemma !== unstressed(lemma)) errors.push(`Write the Lemma "${lemma}" without stress marks`);
  if (categoryId !== CATEGORY_PLACEHOLDER) {
    // `?` is assigned by the writer after sourcing, to the drafts that came through.
    if (!edition.config.categories.some((category) => category.id === categoryId)) {
      errors.push(`Unknown Category "${categoryId}"`);
    } else if (edition.config.categoriesRequiringHistory.includes(categoryId)) {
      errors.push(
        `Category "${categoryId}" requires a Word History, which the tool does not source`,
      );
    }
  }
  const rarity = RaritySchema.safeParse(Number(rarityText));
  if (!rarity.success) errors.push(`Rarity "${rarityText}" is not a whole number from 1 to 5`);
  const text = lemma.normalize('NFC');
  if (!rarity.success || errors.length > 0) return { ok: false, text, errors };
  return {
    ok: true,
    text,
    request: {
      lemma: text,
      categoryId: categoryId === CATEGORY_PLACEHOLDER ? undefined : categoryId,
      rarity: rarity.data,
    },
  };
}

interface Context extends DraftContext {
  readonly sum: SumDictionary;
  readonly hrinchenko: HrinchenkoIndex;
  readonly zipf: (lemma: string) => number;
  readonly sumArticle: SumArticle;
  readonly aspectOf: (lemma: string) => Aspect | undefined;
  /** The Lemmas of the Edition's Words, Retired ones too. */
  readonly wordLemmas: ReadonlySet<string>;
}

/** A Lemma at or above this Zipf is common: rarity 1, never a Rare Word (ADR 0146). */
const COMMON_ZIPF = 2.5;

/**
 * A Word as drafted: the authored shape, except that the sources may leave the
 * part of speech and the primary Definition open, and the list the Category.
 * A draft without the first two fails the schema and goes to the incomplete
 * folder; one without a Category is checked as if it had one.
 */
type WordDraft = Omit<WordInput, 'partOfSpeech' | 'primaryDefinition' | 'categoryId'> &
  Partial<Pick<WordInput, 'partOfSpeech' | 'primaryDefinition' | 'categoryId'>>;

/** The draft's Category field: none when the list left it as `?`. */
function categoryOf(request: WordRequest): Pick<WordDraft, 'categoryId'> {
  return request.categoryId === undefined ? {} : { categoryId: request.categoryId };
}

/** One group of Synonyms for one sense of the word. */
interface GorohSynonymGroup {
  readonly sense?: string;
  readonly synonyms: readonly string[];
  /** The dictionary goroh took the group from. */
  readonly dictionary?: string;
}

/** A goroh synonym article as a group of unstressed Synonyms. */
function groupOf({ sense, dictionary, members }: GorohSynonymArticle): GorohSynonymGroup {
  return {
    ...(sense === '' ? {} : { sense }),
    synonyms: members.map((member) => unstressed(member.headword)),
    ...(dictionary === '' ? {} : { dictionary }),
  };
}

/** What goroh says about a Lemma; each part is empty when goroh has no page. */
interface GorohEntry {
  readonly inflections: readonly GorohInflection[];
  readonly synonymGroups: readonly GorohSynonymGroup[];
  readonly etymologies: readonly GorohEtymology[];
}

/**
 * Drafts a Lemma. When its only article points at another Lemma, follows it
 * one step (`followed` is then the Lemma that pointed): a rare Lemma that is
 * no Word becomes the draft, and a common one or a Word drops the Lemma.
 */
async function draftLemma(
  request: WordRequest,
  context: Context,
  followed?: { readonly lemma: string; readonly definition: string },
): Promise<KindOutcome> {
  const { lemma } = request;
  const flags: Flag[] = [];
  let articles: readonly DictionaryArticle[];
  let goroh: GorohEntry;
  try {
    // Definitions: СУМ-11 from the pinned dump first, then goroh's explanatory
    // dictionaries, sum.in.ua only as a fallback.
    const dumped = context.sumArticle(lemma);
    const fromDump = dumped === undefined ? [] : parseSumDumpArticles(dumped, lemma);
    const definitionsPage =
      fromDump.length > 0 ? undefined : await fetchGoroh(context.client, 'Тлумачення', lemma);
    const definitions =
      fromDump.length > 0
        ? { articles: fromDump, leftOut: [] }
        : definitionsPage === undefined
          ? { articles: [], leftOut: [] }
          : parseDefinitions(definitionsPage, lemma);
    if (definitions.leftOut.length > 0) {
      flags.push({
        kind: 'check',
        message: `goroh articles left out because they don't come from an explanatory dictionary: ${definitions.leftOut.join('; ')}`,
      });
    }
    articles = definitions.articles;
    if (articles.length === 0) {
      const lookup = await context.sum.lookUp(lemma);
      if (!lookup.found) {
        const tried = [gorohUrl('Тлумачення', lemma), ...lookup.tried];
        const basis = await draftWithoutDefinition(request, context, flags, followed);
        if (basis !== undefined) return basis;
        flags.push({
          kind: 'no-entry',
          message: `No dictionary entry found; tried ${tried.join(', ')}`,
        });
        return { drafts: [], flags };
      }
      articles = lookup.articles.filter((article) => sumKey(article.headword) === sumKey(lemma));
      if (articles.length === 0) {
        const basis = await draftWithoutDefinition(request, context, flags, followed);
        if (basis !== undefined) return basis;
        flags.push({
          kind: 'no-entry',
          message: `${lookup.articles[0]?.source.url ?? 'sum.in.ua'} has no article for "${lemma}" (it has ${lookup.articles.map((article) => article.headword).join(', ')})`,
        });
        return { drafts: [], flags };
      }
    }

    const [only] = articles;
    const reference = only?.definitions[0]?.text;
    if (
      followed === undefined &&
      articles.length === 1 &&
      reference !== undefined &&
      isCrossReference(reference)
    ) {
      const followedOutcome = await followReference(request, context, reference);
      if (followedOutcome !== undefined) return followedOutcome;
    }

    // The inflection dictionary is only asked when an article lacks Stress or grammar.
    const needsInflections = articles.some((article) => {
      const grammar = grammarOf(article.labels);
      return (
        readStress(article.headword).length === 0 ||
        grammar.partOfSpeech === undefined ||
        (grammar.partOfSpeech === 'noun' && grammar.gender === undefined)
      );
    });
    const inflection = needsInflections
      ? await fetchGoroh(context.client, 'Словозміна', lemma)
      : undefined;
    const synonyms = await fetchGoroh(context.client, 'Синонімія', lemma);
    const etymology = await fetchGoroh(context.client, 'Етимологія', lemma);
    goroh = {
      inflections: inflection === undefined ? [] : parseInflections(inflection, lemma),
      synonymGroups:
        synonyms === undefined ? [] : readSynonymArticles(synonyms, lemma).map(groupOf),
      etymologies: etymology === undefined ? [] : parseEtymologies(etymology),
    };
    if (needsInflections && goroh.inflections.length === 0) {
      flags.push({
        kind: 'check',
        message:
          'goroh has no inflection entry: Stress and grammar come from the explanatory dictionary only',
      });
    }
  } catch (error) {
    flags.push({ kind: 'fetch-failed', message: errorMessage(error) });
    return { drafts: [], flags };
  }

  const isHomonym = articles.length > 1;
  if (isHomonym) {
    flags.push({
      kind: 'homonym',
      message: `The dictionary has ${String(articles.length)} homonyms, drafted as separate Words; check each one is worth keeping`,
    });
    if (goroh.synonymGroups.length > 0) {
      flags.push({
        kind: 'needs-assignment',
        message: `goroh Synonyms are per sense; assign them by hand: ${goroh.synonymGroups
          .map((group) => `${group.sense ?? '(no gloss)'}: ${group.synonyms.join(', ')}`)
          .join('; ')}`,
      });
    }
    const etymologies = matchingEtymologies(goroh.etymologies, lemma).entries;
    if (etymologies.length > 0) {
      flags.push({
        kind: 'needs-assignment',
        message: `ЕСУМ articles to assign by hand: ${etymologies.map(describeEtymology).join('; ')}`,
      });
    }
  }

  const drafts = articles.map((article) =>
    draftArticle(article, { request, goroh, isHomonym, context }),
  );
  return {
    drafts,
    flags: [...(followed === undefined ? [] : [followedFlag(request, followed)]), ...flags],
  };
}

/**
 * Follows a cross-reference one step. Gives the outcome for the Lemma it
 * points at, or a drop with the reason; `undefined` when no dictionary has
 * that Lemma either, so the cross-reference is drafted as it is.
 */
async function followReference(
  request: WordRequest,
  context: Context,
  definition: string,
): Promise<KindOutcome | undefined> {
  const target = crossReferenceTarget(definition);
  if (target === undefined || target === request.lemma) return undefined;
  const pointsAt = `"${request.lemma}" only points at "${target}" («${definition}»)`;
  const drop = (reason: string): KindOutcome => ({
    drafts: [],
    flags: [{ kind: 'cross-reference', message: `${pointsAt}, ${reason}: left out` }],
  });
  if (context.wordLemmas.has(target)) return drop('already a Word of the Edition');
  const zipf = context.zipf(target);
  if (zipf >= COMMON_ZIPF) return drop(`a common word (Zipf ${zipf.toFixed(2)})`);
  const outcome = await draftLemma(
    { ...request, lemma: target, rarity: rarityBand(zipf) },
    context,
    { lemma: request.lemma, definition },
  );
  return outcome.drafts.length === 0 ? undefined : outcome;
}

function followedFlag(
  request: WordRequest,
  followed: { readonly lemma: string; readonly definition: string },
): Flag {
  return {
    kind: 'followed-reference',
    message: `"${followed.lemma}" only points at "${request.lemma}" («${followed.definition}»): drafted "${request.lemma}" instead`,
  };
}

/**
 * A draft for a Lemma no explanatory dictionary has: from Грінченко, which
 * proves it, else from ЕСУМ's gloss, which only explains it. Neither gives a
 * Definition, so the draft stays incomplete; `undefined` when neither has it.
 */
async function draftWithoutDefinition(
  request: WordRequest,
  context: Context,
  flags: readonly Flag[],
  followed: { readonly lemma: string; readonly definition: string } | undefined,
): Promise<KindOutcome | undefined> {
  const leading = followed === undefined ? [] : [followedFlag(request, followed)];
  const fromHrinchenko = draftFromHrinchenko(request, context, flags);
  if (fromHrinchenko !== undefined) {
    return { ...fromHrinchenko, flags: [...leading, ...fromHrinchenko.flags] };
  }
  const fromEsum = await draftFromEsum(request, context, flags);
  return fromEsum === undefined
    ? undefined
    : { ...fromEsum, flags: [...leading, ...fromEsum.flags] };
}

/**
 * A draft from ЕСУМ's gloss of the Lemma: the citation, no Definition. ЕСУМ
 * is an etymological dictionary, so the draft also needs a normative
 * dictionary that proves the Word before it is ready.
 */
async function draftFromEsum(
  request: WordRequest,
  context: Context,
  flags: readonly Flag[],
): Promise<KindOutcome | undefined> {
  const { lemma } = request;
  const page = await fetchGoroh(context.client, 'Етимологія', lemma);
  if (page === undefined) return undefined;
  const { entries, underOtherHeadword } = matchingEtymologies(parseEtymologies(page), lemma);
  const glossed = entries.flatMap((entry) => {
    const gloss = underOtherHeadword ? entry.variantGlosses[lemma] : entry.gloss;
    return gloss === undefined || gloss === '«тс.»' ? [] : [{ entry, gloss }];
  });
  const [first] = glossed;
  if (first === undefined) return undefined;
  const word: WordDraft = {
    id: context.newId(),
    lemma,
    ...categoryOf(request),
    rarity: request.rarity,
    sources: [
      {
        title: underOtherHeadword
          ? `Горох: етимологія (Етимологічний словник української мови, стаття «${first.entry.headword}»)`
          : 'Горох: етимологія (Етимологічний словник української мови)',
        url: gorohUrl('Етимологія', lemma),
      },
    ],
  };
  const writeFresh: Flag = {
    kind: 'write-fresh',
    message: `No explanatory dictionary has the Lemma; ЕСУМ glosses it ${glossed
      .map(({ entry, gloss }) => `${gloss} (article «${entry.headword}»)`)
      .join(
        ' / ',
      )}. The gloss is a basis, never a quote: write the Definition fresh and prove the Word in a normative dictionary`,
  };
  return {
    drafts: [
      {
        entry: word,
        headword: lemma,
        issues: [
          ...checkDraft(word, context.edition),
          'sources: no normative dictionary has the Lemma yet; cite one that proves the Word',
        ],
        flags: [writeFresh],
        summary: {
          text: lemma,
          group: request.categoryId ?? CATEGORY_PLACEHOLDER,
          examples: 0,
          definition: '',
        },
      },
    ],
    flags,
  };
}

/**
 * A draft from Грінченко's article, for a Lemma no explanatory dictionary
 * has: the grammar of its label and the citation, never its text. Without a
 * Definition it stays incomplete; the flag gives the writer the article as
 * the basis of a Definition written fresh (ADR 0196).
 */
function draftFromHrinchenko(
  request: WordRequest,
  context: Context,
  flags: readonly Flag[],
): KindOutcome | undefined {
  const articles = context.hrinchenko.get(matchKey(request.lemma));
  const [article] = articles ?? [];
  if (articles === undefined || article === undefined) return undefined;
  const grammar = hrinchenkoGrammar(article.gloss);
  const word: WordDraft = {
    id: context.newId(),
    lemma: request.lemma,
    ...grammar,
    ...categoryOf(request),
    rarity: request.rarity,
    sources: [{ ...HRINCHENKO_SOURCE }],
  };
  const writeFresh: Flag = {
    kind: 'write-fresh',
    message: `No explanatory dictionary has the Lemma; Грінченко does: ${articles
      .map(({ gloss, sigla }) => `«${gloss}»${sigla.length === 0 ? '' : ` (${sigla.join('; ')})`}`)
      .join(
        ' / ',
      )}. Its Russian gloss is a basis, never a quote: write the Definition fresh; a folklore Example may be an Example lead`,
  };
  return {
    drafts: [
      {
        entry: word,
        headword: article.headword,
        issues: checkDraft(word, context.edition),
        flags: [writeFresh],
        summary: {
          text: request.lemma,
          group: request.categoryId ?? CATEGORY_PLACEHOLDER,
          examples: 0,
          definition: '',
        },
      },
    ],
    flags,
  };
}

function draftArticle(
  article: DictionaryArticle,
  {
    request,
    goroh,
    isHomonym,
    context,
  }: {
    request: WordRequest;
    goroh: GorohEntry;
    isHomonym: boolean;
    context: Context;
  },
): KindDraft {
  const { lemma } = request;
  const headword = [article.headword, article.homonymNumber]
    .filter((part) => part !== undefined)
    .join(' ');
  const stress = draftStress(article, goroh, lemma);
  const grammar = draftGrammar(article, goroh, isHomonym, () => context.aspectOf(lemma));
  const definitions = draftDefinitions(article);
  const examples = draftExamples(article);
  const synonyms = draftSynonyms(goroh, lemma, isHomonym);
  const etymology = draftEtymology(goroh, lemma, isHomonym);
  const region = definitions.registers.includes('dialectal')
    ? draftRegion({ goroh, lemma, isHomonym, hrinchenko: context.hrinchenko })
    : { region: undefined, sources: [], flags: [] };

  const sources: Source[] = [article.source];
  if (stress.usedInflections || grammar.usedInflections)
    sources.push({ title: 'Горох: словозміна', url: gorohUrl('Словозміна', lemma) });
  sources.push(...synonyms.sources, ...etymology.sources);
  for (const source of region.sources)
    if (!sources.some((known) => known.url === source.url)) sources.push(source);

  // Empty lists and missing values are left out, so drafts read like authored content.
  const word: WordDraft = {
    id: context.newId(),
    lemma,
    ...(stress.stress === undefined || stress.stress.length === 0 ? {} : { stress: stress.stress }),
    ...(grammar.partOfSpeech === undefined ? {} : { partOfSpeech: grammar.partOfSpeech }),
    ...(grammar.gender === undefined ? {} : { gender: grammar.gender }),
    ...(grammar.aspect === undefined ? {} : { aspect: grammar.aspect }),
    ...(definitions.primaryDefinition === undefined
      ? {}
      : { primaryDefinition: definitions.primaryDefinition }),
    ...(definitions.extraDefinitions.length === 0
      ? {}
      : { extraDefinitions: definitions.extraDefinitions }),
    ...(examples.examples.length === 0 ? {} : { examples: examples.examples }),
    ...(synonyms.synonyms.length === 0 ? {} : { synonyms: synonyms.synonyms }),
    ...(etymology.etymology === undefined ? {} : { etymology: etymology.etymology }),
    ...(definitions.registers.length === 0 ? {} : { registers: definitions.registers }),
    ...(region.region === undefined ? {} : { region: region.region }),
    ...categoryOf(request),
    rarity: request.rarity,
    sources,
  };

  const flags: Flag[] = [
    ...headwordFlags(article, headword, lemma, isHomonym),
    ...stress.flags,
    ...grammar.flags,
    ...definitions.flags,
    ...examples.flags,
    ...synonyms.flags,
    ...etymology.flags,
    ...region.flags,
  ];
  const filtered = filterWord(word);
  flags.push(...filtered.flags);
  if (grammar.gender === 'plural-only') {
    flags.push({ kind: 'plural-only', message: 'A plural-only noun' });
  }
  return {
    entry: word,
    headword,
    issues: [...checkDraft(word, context.edition), ...filtered.issues],
    flags,
    summary: {
      text: lemma,
      group: request.categoryId ?? CATEGORY_PLACEHOLDER,
      examples: examples.examples.length,
      definition: word.primaryDefinition ?? '',
    },
  };
}

/** What a drafting step found, with what a human must look at. */
type Step<T> = T & { readonly flags: readonly Flag[] };

/** A step's result with the sources it drew on, which the draft cites. */
type Cited<T> = Step<T> & { readonly sources: readonly Source[] };

function flagOf(kind: FlagKind, message: string): Flag {
  return { kind, message };
}

function headwordFlags(
  article: DictionaryArticle,
  headword: string,
  lemma: string,
  isHomonym: boolean,
): Flag[] {
  const flags: Flag[] = [];
  if (isHomonym) {
    flags.push(
      flagOf(
        'homonym',
        `One of the homonyms: ${headword} — ${article.definitions[0]?.text ?? '(no Definition)'}`,
      ),
    );
  }
  if (matchKey(article.headword) !== matchKey(lemma)) {
    flags.push(
      flagOf(
        'spelling-differs',
        `The dictionary spells the headword ${unstressed(article.headword)}`,
      ),
    );
  }
  return flags;
}

/** Stress: the article's own mark, checked against the inflection dictionary. */
function draftStress(
  article: DictionaryArticle,
  goroh: GorohEntry,
  lemma: string,
): Step<{ stress: number[] | undefined; usedInflections: boolean }> {
  const flags: Flag[] = [];
  const articleStress = readStress(article.headword);
  const candidates = uniqueStresses(goroh.inflections);
  let stress: number[] | undefined;
  let usedInflections = false;
  if (articleStress.length > 0) {
    stress = articleStress;
    if (candidates.some((candidate) => sameNumbers(candidate.stress, articleStress))) {
      usedInflections = true;
    } else if (candidates.length > 0) {
      flags.push(
        flagOf(
          'sources-disagree',
          `Stress: the explanatory dictionary has ${article.headword}, goroh's inflection dictionary has ${candidates.map((candidate) => candidate.headword).join(', ')}; the draft keeps ${article.headword}`,
        ),
      );
    }
  } else if (candidates.length === 1) {
    stress = candidates[0]?.stress;
    usedInflections = true;
  } else if (candidates.length === 0) {
    // Dictionaries leave the Stress of a one-vowel Lemma unmarked: there is one place for it.
    const vowels = [...lemma.matchAll(/[аеєиіїоуюя]/giu)].map(({ index }) => index);
    if (vowels.length === 1) stress = vowels;
    else flags.push(flagOf('stress-unresolved', 'No source marks the Stress'));
  } else {
    flags.push(
      flagOf(
        'stress-unresolved',
        `goroh lists different Stresses for "${lemma}": ${candidates
          .map((candidate) => [candidate.headword, candidate.gloss].filter(Boolean).join(' '))
          .join(', ')}`,
      ),
    );
  }
  if (stress !== undefined && stress.length > 1) {
    flags.push(
      flagOf(
        'several-stresses',
        `Several valid Stresses: ${articleStress.length > 0 ? article.headword : (goroh.inflections[0]?.headword ?? lemma)}`,
      ),
    );
  }
  return { stress, usedInflections, flags };
}

/** LOCAL, easy wave 30.12, never committed: nouns of the common gender goroh names two genders of. */
const EASY_COMMON = new Set(
  'трудяга зайда пройда бідолаха волоцюга шибайголова непосида забіяка роззява нездара незграба нероба злюка нечупара гуляка бродяга хапуга зануда ледацюга нікчема бідака сіромаха торохтійка задавака підлиза плакса сплюха соня базіка писака служака розтяпа недотепа нечема п’яничка невдаха здоровань скнара паливода невдаха задирака посіпака сирота танцюра приблуда злодюга рева плакса скнара галайда проноза предтеча дока лівша тамада причепа недолуга байда гаркуша вереда нечепура білоручка недоторка зірвиголова знайда забрьоха зайдиголова замазура невмивака хитрюга розумака горопаха привереда скупердяга маруда симпатяга відчаюга швендя вискочка вихваляка дрімайло книгоноша заброда міхоноша підлиза розтяпа нечоса похнюпа розтелепа пролаза нечема настира бездара перебреха закрутиголова суціга хапуга зівака жаднюга крутиголова рюма кривляка обжера забіячка'.split(' '),
);

/**
 * Part of speech and gender: the article's own labels first, then goroh's
 * entries for the same word (same Stress, when the article marks it). A
 * verb's aspect comes from the article's labels, else from the headword list
 * when it names one; without either the draft is flagged for `pnpm content forms`.
 */
function draftGrammar(
  article: DictionaryArticle,
  goroh: GorohEntry,
  isHomonym: boolean,
  listedAspect: () => Aspect | undefined,
): Step<{
  partOfSpeech: PartOfSpeech | undefined;
  gender: Gender | undefined;
  aspect: Aspect | undefined;
  usedInflections: boolean;
}> {
  const flags: Flag[] = [];
  let usedInflections = false;
  const articleStress = readStress(article.headword);
  const sumGrammar = grammarOf(article.labels);
  const sameWord =
    articleStress.length > 0
      ? goroh.inflections.filter((entry) => sameNumbers(readStress(entry.headword), articleStress))
      : goroh.inflections;
  const gorohParts = unique(sameWord.flatMap((entry) => tagValues(entry.tags, PARTS_OF_SPEECH)));
  let partOfSpeech = sumGrammar.partOfSpeech;
  if (partOfSpeech === undefined && gorohParts.length === 1) {
    partOfSpeech = gorohParts[0];
    usedInflections = true;
  } else if (partOfSpeech === undefined) {
    flags.push(
      flagOf(
        'missing-data',
        gorohParts.length === 0
          ? 'No source names the part of speech'
          : `goroh names several parts of speech: ${gorohParts.join(', ')}`,
      ),
    );
  } else if (!isHomonym && gorohParts.length === 1 && gorohParts[0] !== partOfSpeech) {
    flags.push(
      flagOf(
        'sources-disagree',
        `Part of speech: the explanatory dictionary has ${partOfSpeech}, goroh ${String(gorohParts[0])}`,
      ),
    );
  }

  let gender: Gender | undefined;
  if (partOfSpeech === 'noun') {
    const gorohGenders = unique(
      sameWord
        .filter((entry) => entry.tags.includes('іменник'))
        .flatMap((entry) => tagValues(entry.tags, GENDERS)),
    );
    gender = sumGrammar.gender;
    if (gender === undefined && gorohGenders.length === 1) {
      gender = gorohGenders[0];
      usedInflections = true;
    } else if (gender === undefined && EASY_COMMON.has(article.headword.normalize('NFD').replace(/[\u0301\d\s]/gu, '').normalize('NFC').toLowerCase())) {
      gender = 'common';
    } else if (gender === undefined) {
      flags.push(flagOf('missing-data', 'No source names the gender'));
    } else if (!isHomonym && gorohGenders.length === 1 && gorohGenders[0] !== gender) {
      flags.push(
        flagOf(
          'sources-disagree',
          `Gender: the explanatory dictionary has ${gender}, goroh ${String(gorohGenders[0])}`,
        ),
      );
    }
  }
  let aspect = partOfSpeech === 'verb' ? sumGrammar.aspect : undefined;
  if (partOfSpeech === 'verb' && aspect === undefined) {
    aspect = listedAspect();
    flags.push(
      aspect === undefined
        ? flagOf('missing-data', 'No source names the aspect')
        : flagOf(
            'check',
            `No dictionary article names the aspect; the headword list (dict_uk) gives "${aspect}"`,
          ),
    );
  }
  return { partOfSpeech, gender, aspect, usedInflections, flags };
}

/** The Definitions, and the Registers among the labels of the article and its primary Definition. */
function draftDefinitions(article: DictionaryArticle): Step<{
  primaryDefinition: string | undefined;
  extraDefinitions: string[];
  registers: Register[];
}> {
  const flags: Flag[] = [];
  const [primary, ...extra] = article.definitions;
  const labels = [...article.labels, ...(primary?.labels ?? [])];
  // A label on a meaning holds for that meaning only, so it marks the Word
  // when the article carries it or every meaning does: СУМ may label just the
  // first meaning `заст.`.
  const marksWord = (label: string) =>
    article.labels.includes(label) ||
    article.definitions.every((definition) => definition.labels.includes(label));
  const registers = unique(
    labels.filter(marksWord).flatMap((label) => {
      const register = REGISTERS[label];
      return register === undefined ? [] : [register];
    }),
  );
  const otherLabels = unique(labels.filter((label) => !KNOWN_LABELS.has(label)));
  if (otherLabels.length > 0) {
    flags.push(
      flagOf('other-labels', `Dictionary labels not carried over: ${otherLabels.join(', ')}`),
    );
  }
  const primaryUncarried =
    primary?.labels.some((label) => REGISTERS[label] !== undefined && !marksWord(label)) ?? false;
  const labelledMeanings = [
    ...(primary !== undefined && primaryUncarried ? [primary] : []),
    ...extra.filter((definition) => definition.labels.length > 0),
  ];
  if (labelledMeanings.length > 0) {
    flags.push(
      flagOf(
        'other-labels',
        `Labels of other meanings, not carried over: ${labelledMeanings
          .map((definition) => `«${definition.text}» ${unique(definition.labels).join(', ')}`)
          .join('; ')}`,
      ),
    );
  }
  return {
    primaryDefinition: primary === undefined ? undefined : withoutHomonymIndexes(primary.text),
    extraDefinitions: extra.map((definition) => withoutHomonymIndexes(definition.text)),
    registers,
    flags,
  };
}

function draftExamples(article: DictionaryArticle): Step<{ examples: Example[] }> {
  const flags: Flag[] = [];
  if (article.unmarkedExamples) {
    flags.push(
      flagOf(
        'unmarked-examples',
        'sum.in.ua prints some Examples without italics; they are left out, and the Definition is cut at its first sentence',
      ),
    );
  }
  const examples = article.examples.map((example): Example => {
    const author = authorOf(example.citation);
    return { text: asSentence(example.text), ...(author === undefined ? {} : { author }) };
  });
  return { examples, flags };
}

/** goroh's Synonyms from its synonym dictionaries; a homonym's are assigned by hand. */
function draftSynonyms(
  goroh: GorohEntry,
  lemma: string,
  isHomonym: boolean,
): Cited<{ synonyms: string[] }> {
  if (isHomonym || goroh.synonymGroups.length === 0)
    return { synonyms: [], sources: [], flags: [] };
  const flags: Flag[] = [];
  const sources: Source[] = [];
  const taken = goroh.synonymGroups.filter((group) => isSynonymDictionary(group.dictionary));
  const leftOut = goroh.synonymGroups.filter((group) => !isSynonymDictionary(group.dictionary));
  const synonyms = unique(taken.flatMap((group) => group.synonyms)).filter(
    (synonym) => synonym !== lemma,
  );
  if (synonyms.length > 0) {
    const dictionaries = unique(
      taken.flatMap((group) => (group.dictionary === undefined ? [] : [group.dictionary])),
    );
    sources.push({
      title: `Горох: синонімія (${dictionaries.join('; ')})`,
      url: gorohUrl('Синонімія', lemma),
    });
  }
  if (leftOut.length > 0) {
    flags.push(
      flagOf(
        'check',
        `goroh words left out because they don't come from a synonym dictionary: ${leftOut
          .map((group) => `${group.dictionary ?? '(no dictionary)'}: ${group.synonyms.join(', ')}`)
          .join('; ')}`,
      ),
    );
  }
  return { synonyms, sources, flags };
}

/**
 * A dialect Word's Region from the sigla of its one Грінченко article and the
 * gloss of its one ЕСУМ article; a homonym's is assigned by hand.
 */
function draftRegion({
  goroh,
  lemma,
  isHomonym,
  hrinchenko,
}: {
  goroh: GorohEntry;
  lemma: string;
  isHomonym: boolean;
  hrinchenko: HrinchenkoIndex;
}): Cited<{ region: string | undefined }> {
  if (isHomonym) return { region: undefined, sources: [], flags: [] };
  const articles = hrinchenko.get(matchKey(lemma)) ?? [];
  const { entries, underOtherHeadword } = matchingEtymologies(goroh.etymologies, lemma);
  const [esum] = entries;
  const esumGloss =
    entries.length !== 1 || esum === undefined
      ? undefined
      : underOtherHeadword
        ? esum.variantGlosses[lemma]
        : esum.gloss;
  const finding = regionOfSigla({
    hrinchenko: articles.length === 1 ? (articles[0]?.sigla ?? []) : [],
    esum: esumGloss === undefined ? [] : esumSigla(esumGloss),
  });
  const named = finding.places.map(describePlace).join(', ');
  if (finding.kind === 'found') {
    const sources: Source[] = [];
    if (finding.places.some((place) => place.source === 'Грінченко'))
      sources.push({ ...HRINCHENKO_SOURCE });
    if (finding.places.some((place) => place.source === 'ЕСУМ'))
      sources.push({
        title: 'Горох: етимологія (Етимологічний словник української мови)',
        url: gorohUrl('Етимологія', lemma),
      });
    return {
      region: finding.region,
      sources,
      flags: [flagOf('region-sourced', `Region «${finding.region}» from ${named}: check it`)],
    };
  }
  const flags =
    finding.places.length === 0
      ? []
      : [
          flagOf(
            'check',
            finding.kind === 'unclear'
              ? `The sigla point at places far apart: ${named}; pick the Region by hand`
              : `The sigla name places the Edition has no Region for: ${named}`,
          ),
        ];
  return { region: undefined, sources: [], flags };
}

function describePlace({ siglum, source, place }: SiglumPlace): string {
  return `${source} «${siglum}» (${place})`;
}

/** The etymology of the one ЕСУМ article about the Lemma; a homonym's is assigned by hand. */
function draftEtymology(
  goroh: GorohEntry,
  lemma: string,
  isHomonym: boolean,
): Cited<{ etymology: string | undefined }> {
  if (isHomonym) return { etymology: undefined, sources: [], flags: [] };
  const { entries, underOtherHeadword } = matchingEtymologies(goroh.etymologies, lemma);
  const [chosen] = entries;
  if (entries.length === 1 && chosen !== undefined && chosen.text !== '') {
    return {
      etymology: withoutHomonymIndexes(chosen.text).replace(/;$/, '.'),
      sources: [
        {
          title: underOtherHeadword
            ? `Горох: етимологія (Етимологічний словник української мови, стаття «${chosen.headword}»)`
            : 'Горох: етимологія (Етимологічний словник української мови)',
          url: gorohUrl('Етимологія', lemma),
        },
      ],
      flags: underOtherHeadword
        ? [
            flagOf(
              'check',
              `The etymology is that of the ЕСУМ article ${describeEtymology(chosen)}, which lists "${lemma}"`,
            ),
          ]
        : [],
    };
  }
  return {
    etymology: undefined,
    sources: [],
    flags:
      entries.length > 1
        ? [
            flagOf(
              'needs-assignment',
              `Several ЕСУМ articles fit: ${entries.map(describeEtymology).join('; ')}`,
            ),
          ]
        : [],
  };
}

/**
 * The schema's verdict, then the build's own checks against the Edition's
 * content, as `field: message`. The build checks need a Word that passed the
 * schema, so they run once it does. A draft without a Category is checked
 * with the Edition's first Category that needs no Word History in its place:
 * the writer assigns the real one, and `content check` checks it then.
 */
function checkDraft(word: WordDraft, edition: EditionFolder): string[] {
  const stand = edition.config.categories.find(
    (category) => !edition.config.categoriesRequiringHistory.includes(category.id),
  );
  const checked =
    word.categoryId === undefined && stand !== undefined ? { ...word, categoryId: stand.id } : word;
  return draftIssues(WordSchema, (valid) => edition.checkNewWords([valid]), '(word)', checked);
}

/**
 * The ЕСУМ articles about the Lemma: those headed by it, or else those that
 * list it among their related words.
 */
function describeEtymology(entry: GorohEtymology): string {
  return [entry.headword, entry.gloss].filter(Boolean).join(' ');
}

function uniqueStresses(
  entries: readonly GorohInflection[],
): { stress: number[]; headword: string; gloss?: string }[] {
  const seen = new Map<string, { stress: number[]; headword: string; gloss?: string }>();
  for (const entry of entries) {
    const stress = readStress(entry.headword);
    if (stress.length === 0) continue;
    const key = stress.join(',');
    if (!seen.has(key)) {
      seen.set(key, {
        stress,
        headword: entry.headword,
        ...(entry.gloss === undefined ? {} : { gloss: entry.gloss }),
      });
    }
  }
  return [...seen.values()];
}

const PARTS_OF_SPEECH: Readonly<Record<string, PartOfSpeech>> = {
  іменник: 'noun',
  дієслово: 'verb',
  прикметник: 'adjective',
  прислівник: 'adverb',
  займенник: 'pronoun',
  числівник: 'numeral',
  прийменник: 'preposition',
  сполучник: 'conjunction',
  частка: 'particle',
  вигук: 'interjection',
};

const GENDERS: Readonly<Record<string, Gender>> = {
  'чоловічий рід': 'masculine',
  'жіночий рід': 'feminine',
  'середній рід': 'neuter',
  'спільний рід': 'common',
  множинний: 'plural-only',
};

/** СУМ labels by their full names. A gender label marks a noun; `множина` after the headword marks a plural-only noun. */
const SUM_GENDERS: Readonly<Record<string, Gender>> = {
  'чоловічий рід': 'masculine',
  'жіночий рід': 'feminine',
  'середній рід': 'neuter',
  'спільний рід': 'common',
  множина: 'plural-only',
};

const SUM_PARTS_OF_SPEECH: Readonly<Record<string, PartOfSpeech>> = {
  прислівник: 'adverb',
  займенник: 'pronoun',
  числівник: 'numeral',
  прийменник: 'preposition',
  сполучник: 'conjunction',
  частка: 'particle',
  вигук: 'interjection',
  'доконаний вид': 'verb',
  'недоконаний вид': 'verb',
};

/** Register labels by their full names: sum.in.ua says `діалектне`, goroh `діалектизм`. */
const REGISTERS: Readonly<Record<string, Register>> = {
  застаріле: 'archaic',
  діалектне: 'dialectal',
  діалектизм: 'dialectal',
  книжне: 'bookish',
  розмовне: 'colloquial',
};

const KNOWN_LABELS = new Set([
  ...Object.keys(SUM_GENDERS),
  ...Object.keys(SUM_PARTS_OF_SPEECH),
  ...Object.keys(REGISTERS),
]);

/** СУМ labels a verb's aspect by; a verb with both labels is of both aspects. */
const SUM_ASPECTS: Readonly<Record<string, Aspect>> = {
  'доконаний вид': 'perfective',
  'недоконаний вид': 'imperfective',
};

function aspectOf(labels: readonly string[]): Aspect | undefined {
  const aspects = unique(tagValues(labels, SUM_ASPECTS));
  if (aspects.length > 1) return 'both';
  return aspects[0];
}

function grammarOf(labels: readonly string[]): {
  partOfSpeech?: PartOfSpeech;
  gender?: Gender;
  aspect?: Aspect;
} {
  const aspect = aspectOf(labels);
  const genders = labels.flatMap((label) => {
    const gender = SUM_GENDERS[label];
    return gender === undefined ? [] : [gender];
  });
  // After a verb's endings, `множина` introduces its plural form (`мн. гарка́влять`).
  const isVerb = labels.some((label) => SUM_PARTS_OF_SPEECH[label] === 'verb');
  if (isVerb && genders.every((gender) => gender === 'plural-only'))
    return { partOfSpeech: 'verb', ...(aspect === undefined ? {} : { aspect }) };
  if (genders.length > 0) {
    // A gender wins over `множина`, which may just note a usual plural; two
    // genders (`ч. і ж.`) leave the choice to a human.
    const proper = unique(genders.filter((value) => value !== 'plural-only'));
    if (proper.length > 1) return { partOfSpeech: 'noun' };
    return { partOfSpeech: 'noun', gender: proper[0] ?? 'plural-only' };
  }
  for (const label of labels) {
    const partOfSpeech = SUM_PARTS_OF_SPEECH[label];
    if (partOfSpeech === 'verb' && aspect !== undefined) return { partOfSpeech, aspect };
    if (partOfSpeech !== undefined) return { partOfSpeech };
  }
  return {};
}

function tagValues<T>(tags: readonly string[], values: Readonly<Record<string, T>>): T[] {
  return tags.flatMap((tag) => {
    const value = values[tag];
    return value === undefined ? [] : [value];
  });
}

/**
 * The author from a citation such as `Михайло Коцюбинський, II, 1955, 244`,
 * `В. Кучер`, `Іван Ле` or `Б.-І. Антонич`: its first part when that reads as
 * a person's name (initials allowed), not a book, a paper or `із журналу`.
 */
export function authorOf(citation: string | undefined): string | undefined {
  const first = citation?.split(',')[0]?.trim();
  if (first === undefined || first === '') return undefined;
  const words = first.split(/\s+/);
  const surname = words.at(-1) ?? '';
  const isName =
    words.length <= 4 &&
    words.every((word) => /^\p{Lu}/u.test(word)) &&
    !surname.endsWith('.') &&
    Array.from(surname).length >= 2 &&
    words
      .slice(0, -1)
      .every((word) => !word.endsWith('.') || /^\p{Lu}\.(?:-\p{Lu}\.)*$/u.test(word));
  return isName ? first : undefined;
}

/** sum.in.ua prints Examples without their final full stop. */
function asSentence(text: string): string {
  return /[.!?…»"”)\]]$/.test(text) ? text : `${text}.`;
}

function sameNumbers(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function unique<T>(values: readonly T[]): T[] {
  return [...new Set(values)];
}
