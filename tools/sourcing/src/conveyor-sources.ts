/**
 * The sourcing stages the Word conveyor (`pnpm content conveyor words`) runs
 * in-process: the pick of `source:lemmas` and `source:words`, each with the
 * same sources and defaults as its command, over one polite client and the
 * shared cache. The sources are loaded once per run, not once per chunk.
 */
import type { ContentSnapshot } from '@slovo/contracts/api';
import type { EditionFolder } from '@slovo/language-pack/edition';

import { esumArticles, fetchGoroh } from './goroh';
import { cachedHrinchenko } from './hrinchenko';
import { randomFromSeed, sourceLemmas } from './lemma-candidates';
import {
  loadHeadwords,
  loadPlugIndex,
  loadSumArticles,
  loadSumHeadwords,
  loadWiktionaryLabels,
  loadWordfreq,
  type Download,
} from './lemma-sources';
import type { SourcingResult } from './pipeline';
import { HostUnreachableError, type Clock, type Fetch, PoliteClient } from './polite-client';
import { sourceWords } from './source-words';
import type { SumArticle } from './sum-dump';
import { formSuggester } from './word-forms';
import { zipfOf } from './wordfreq';

export interface ConveyorSourceOptions {
  readonly cacheDir: string;
  readonly download: Download;
  readonly fetch: Fetch;
  readonly clock: Clock;
  readonly minIntervalMs: number;
  readonly log: (message: string) => void;
  /** ГРАК asked once per drafted Lemma (ADR 0196): on by default. */
  readonly grac?: 'on' | 'off';
  /** The PluG index, built once into the cache (ADR 0196): on by default. */
  readonly plug?: 'on' | 'off';
}

export interface LemmaPick {
  readonly count: number;
  readonly pos: string | undefined;
  readonly rarity: string | undefined;
  /** Lemmas to leave out besides the Edition's own, e.g. every earlier conveyor pick. */
  readonly exclude: ReadonlySet<string>;
  /** Lists of Lemmas held on other machines, as `source:lemmas --exclude` reads them. */
  readonly excludeLists?: readonly string[];
  /** The letters a Lemma may start with, so waves on several machines pick apart; all by default. */
  readonly letters?: string | undefined;
  readonly snapshot: ContentSnapshot;
  readonly alphabet: readonly string[];
  readonly seed: number;
}

export interface ConveyorSources {
  /** `source:lemmas` with its defaults: the СУМ-11 headwords kept, ЕСУМ asked through goroh. */
  pick(
    request: LemmaPick,
  ): Promise<{ ok: true; list: string } | { ok: false; errors: readonly string[] }>;
  /**
   * `source:words` on a list into `outDir/words`, with Грінченко once its
   * index is built and a verb's aspect from the headword list when no article names it.
   */
  source(request: {
    readonly list: string;
    readonly outDir: string;
    readonly edition: EditionFolder;
  }): Promise<SourcingResult>;
  /** The headword list, for the form suggestions of the gate. */
  readonly headwords: string;
  /** СУМ-11 from the pinned dump: the drafts' Definitions, which the sourced gate verifies against it. */
  readonly sumArticle: SumArticle;
}

/** Loads the pick's and the sourcing's files once from the cache, downloading what is missing. */
export async function conveyorSources(options: ConveyorSourceOptions): Promise<ConveyorSources> {
  const sources = { cacheDir: options.cacheDir, download: options.download, log: options.log };
  const headwords = await loadHeadwords(sources);
  const frequencies = await loadWordfreq(sources);
  const labelled = await loadWiktionaryLabels(sources);
  const sumHeadwords = await loadSumHeadwords(sources);
  const sumArticle = await loadSumArticles(sources);
  const plug = options.plug === 'off' ? undefined : await loadPlugIndex(sources);
  const client = new PoliteClient(
    options.fetch,
    options.clock,
    options.cacheDir,
    options.minIntervalMs,
    options.log,
  );
  const zipf = (lemma: string) => zipfOf(frequencies, lemma);
  const hrinchenko = cachedHrinchenko(options.cacheDir) ?? new Map();
  const suggest = formSuggester(headwords);
  // A verb's aspect from dict_uk's tags when no article names it; a doubt leaves it open.
  const aspectOf = (lemma: string) => {
    const suggestion = suggest({ lemma, partOfSpeech: 'verb' });
    return 'aspect' in suggestion ? suggestion.aspect : undefined;
  };
  const inEsum = async (lemma: string) => {
    try {
      const page = await fetchGoroh(client, 'Етимологія', lemma, { keepNotFound: true });
      return page !== undefined && esumArticles(page, lemma).entries.length > 0;
    } catch (error) {
      if (!(error instanceof HostUnreachableError)) throw error;
      return false;
    }
  };
  return {
    headwords,
    sumArticle,
    async pick(request) {
      const result = await sourceLemmas({
        labelled,
        inEsum,
        sumHeadwords,
        headwords,
        zipf,
        alphabet: request.alphabet,
        existingLemmas: request.snapshot.words.map(({ lemma }) => lemma),
        excludeLists: [[...request.exclude].join('\n'), ...(request.excludeLists ?? [])],
        options: {
          count: String(request.count),
          pos: request.pos,
          rarity: request.rarity,
          letters: request.letters,
        },
        random: randomFromSeed(request.seed),
      });
      return result.ok ? { ok: true, list: result.list } : result;
    },
    source({ list, outDir, edition }) {
      return sourceWords({
        edition,
        outDir,
        cacheDir: options.cacheDir,
        fetch: options.fetch,
        clock: options.clock,
        random: Math.random,
        minIntervalMs: options.minIntervalMs,
        log: options.log,
        lemmaList: list,
        hrinchenko,
        zipf,
        sumArticle,
        aspectOf,
        grac: options.grac ?? 'on',
        ...(plug === undefined ? {} : { plug }),
      });
    },
  };
}
