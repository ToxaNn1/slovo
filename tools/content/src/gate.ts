/**
 * `pnpm content gate`: one deterministic verdict per Word draft of a folder,
 * from the checks a wave runs by hand, with no language model:
 *
 * - on sourced drafts (`--sourced`), as `source:words` wrote them before the
 *   rewrite, `verify` alone: the quote must be on the page the first source
 *   cites. After the rewrite the source is the Edition's own, with no page.
 * - on rewritten drafts, `forms`, `check`, `games` and `have`: an
 *   unambiguous aspect or plural-only mark is set in the draft file before
 *   the content rules read it; the rest of each check is a flag, as is each
 *   break of ADR 0146 on the Examples (./examples.ts).
 *
 * Each draft is `pass`, `fix` with the flags a writer acts on, or `drop` with
 * the reason. The verdicts go to `gate.json` (`GateReport`), which the model
 * step and the Word conveyor read; a short summary is printed. Pages come
 * only through the sourcing tool's polite client and its shared cache.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';

import { z } from 'zod';

import type { EditionConfig, Word } from '@slovo/contracts';
import type { ContentSnapshot } from '@slovo/contracts/api';
import { plainText, quoteOf, squash } from '@slovo/content-rules';
import { SUM_11_SOURCE, type PoliteClient, type SumArticle } from '@slovo/sourcing';

import { exampleFlags } from './examples';
import { formAction, type Suggest } from './forms';
import { draftGames, optionLines, type WordGameOptions } from './games';
import { readDraftFiles, withoutId, type Draft } from './input';
import { checkPage, type Outcome } from './verify';
import { ruleRefusals } from './writes';

/** Which drafts the gate reads: as sourced, before the rewrite, or rewritten. */
export type GateMode = 'sourced' | 'rewritten';

/** One draft's verdict: it passes, it needs the flags fixed, or it is dropped for the reason. */
export type GateVerdict =
  | { readonly verdict: 'pass' }
  | { readonly verdict: 'fix'; readonly flags: readonly string[] }
  | {
      readonly verdict: 'drop';
      readonly reason: string;
      /** The draft may pass in a later run: its page could not be fetched this time. */
      readonly retry: boolean;
    };

/** One draft in `gate.json`. */
export type GateEntry = GateVerdict & {
  /** The draft's file name in the drafts folder. */
  readonly file: string;
  readonly id: string;
  readonly lemma: string;
  /** What the writer should know but need not act on, such as a live homonym. */
  readonly notes: readonly string[];
  /** The fields the gate set in the draft file, as `forms` words them. */
  readonly applied: readonly string[];
};

/** `gate.json`: the run's mode, the count per verdict and one entry per draft, in file order. */
export interface GateReport {
  readonly mode: GateMode;
  readonly counts: Readonly<Record<GateVerdict['verdict'], number>>;
  readonly drafts: readonly GateEntry[];
}

/** `gate.json` as the model step and the conveyor read it back: parsed once, where it enters. */
const GateEntrySchema = z
  .object({
    file: z.string(),
    id: z.string(),
    lemma: z.string(),
    notes: z.array(z.string()),
    applied: z.array(z.string()),
  })
  .and(
    z.discriminatedUnion('verdict', [
      z.object({ verdict: z.literal('pass') }),
      z.object({ verdict: z.literal('fix'), flags: z.array(z.string()) }),
      z.object({ verdict: z.literal('drop'), reason: z.string(), retry: z.boolean() }),
    ]),
  );

export const GateReportSchema = z.object({
  mode: z.enum(['sourced', 'rewritten']),
  counts: z.object({ pass: z.number(), fix: z.number(), drop: z.number() }),
  drafts: z.array(GateEntrySchema),
});

/** Reads a `gate.json` a run wrote. */
export function readGateReport(file: string): GateReport {
  return GateReportSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
}

/** The Edition as the games read it. */
type GamesEdition = Parameters<typeof draftGames>[0]['edition'];

export type GateRequest =
  | {
      readonly mode: 'sourced';
      /** The drafts folder. */
      readonly folder: string;
      /** Where `gate.json` goes. */
      readonly out: string;
      readonly client: PoliteClient;
      /** СУМ-11 from the pinned dump, which a draft citing it without a page is verified against. */
      readonly sumArticle?: SumArticle;
    }
  | {
      readonly mode: 'rewritten';
      readonly folder: string;
      readonly out: string;
      readonly config: EditionConfig;
      readonly edition: GamesEdition;
      /** The live content the drafts are checked against. */
      readonly snapshot: ContentSnapshot;
      /** The dictionary's aspect and plural-only mark of a verb or noun. */
      readonly suggest: Suggest;
      readonly today: Date;
    };

/** The verdicts and the summary, or the problems that kept the gate from reading the drafts. */
export type GateResult =
  | { readonly ok: true; readonly report: GateReport; readonly summary: readonly string[] }
  | { readonly ok: false; readonly problems: readonly string[] };

/** A Definition of the collection is a full phrase of this many characters. */
const DEFINITION_LENGTH = { least: 35, most: 80 } as const;

/** Gives every draft of the folder its verdict and writes `gate.json`. */
export async function gate(request: GateRequest): Promise<GateResult> {
  const read = readDraftFiles(request.folder);
  if (!read.ok) return { ok: false, problems: read.problems };
  const entries =
    request.mode === 'sourced'
      ? await sourcedVerdicts(read.drafts, request.client, request.sumArticle ?? (() => undefined))
      : rewrittenVerdicts(read.drafts, request);
  const report: GateReport = {
    mode: request.mode,
    counts: {
      pass: entries.filter(({ verdict }) => verdict === 'pass').length,
      fix: entries.filter(({ verdict }) => verdict === 'fix').length,
      drop: entries.filter(({ verdict }) => verdict === 'drop').length,
    },
    drafts: entries,
  };
  writeFileSync(request.out, `${JSON.stringify(report, null, 2)}\n`);
  return { ok: true, report, summary: summaryOf(report, request.out) };
}

/** One line per draft that does not pass, then the counts. */
function summaryOf(report: GateReport, out: string): string[] {
  const { pass, fix, drop } = report.counts;
  return [
    ...report.drafts.flatMap((entry) => {
      if (entry.verdict === 'pass') return [];
      const why =
        entry.verdict === 'drop'
          ? entry.reason
          : `${String(entry.flags.length)} flag${entry.flags.length === 1 ? '' : 's'}: ${entry.flags[0] ?? ''}`;
      return [[entry.verdict, entry.file, entry.lemma, why].join('\t')];
    }),
    `${String(report.drafts.length)} drafts: ${String(pass)} pass, ${String(fix)} fix, ${String(drop)} drop. Verdicts: ${out}`,
  ];
}

/** What every draft is named by in `gate.json`. */
function namesOf({ draft, file }: Draft) {
  return {
    file: basename(file),
    id: typeof draft['id'] === 'string' ? draft['id'] : '',
    lemma: typeof draft['lemma'] === 'string' ? draft['lemma'] : '',
  };
}

/** What `verify` reads of a sourced Word draft, which has no Category yet: its Definition and first source's page. */
const SourcedQuote = z.object({
  lemma: z.string(),
  primaryDefinition: z.string().min(1),
  sources: z.array(z.object({ title: z.string(), url: z.string().optional() })).min(1),
});

const VERIFY_REASON: Readonly<Record<Exclude<Outcome, 'ok'>, string>> = {
  miss: 'the quote is not on the cited page',
  llm: "only a language model's block of the page holds the quote",
  'fetch-failed': 'the page could not be fetched',
  unverified: 'the first source has no page',
};

/** `verify` on each sourced draft: a quote not on a dictionary block of its page drops it. */
async function sourcedVerdicts(
  drafts: readonly Draft[],
  client: PoliteClient,
  sumArticle: SumArticle,
): Promise<GateEntry[]> {
  const entries: GateEntry[] = [];
  for (const draft of drafts) {
    const names = { ...namesOf(draft), notes: [], applied: [] };
    const parsed = SourcedQuote.safeParse(draft.draft);
    if (!parsed.success) {
      const problems = parsed.error.issues.map(
        ({ path, message }) => `${path.join('.')} ${message}`,
      );
      entries.push({
        ...names,
        verdict: 'drop',
        reason: `not a Word draft: ${problems.join('; ')}`,
        retry: false,
      });
      continue;
    }
    const { lemma, primaryDefinition, sources } = parsed.data;
    const url = sources[0]?.url;
    const fromDump = url === undefined && sources[0]?.title === SUM_11_SOURCE.title;
    const { outcome, detail } = fromDump
      ? inSumDump(primaryDefinition, sumArticle(lemma))
      : url === undefined
        ? { outcome: 'unverified' as const, detail: undefined }
        : await checkPage(primaryDefinition, url, client);
    if (outcome === 'ok') {
      entries.push({ ...names, verdict: 'pass' });
      continue;
    }
    const reason =
      outcome === 'fetch-failed'
        ? `verify fetch-failed: ${detail ?? VERIFY_REASON[outcome]}, retry in a later run`
        : `verify ${outcome}: ${VERIFY_REASON[outcome]}${detail === undefined ? '' : `: ${detail}`}`;
    entries.push({ ...names, verdict: 'drop', reason, retry: outcome === 'fetch-failed' });
  }
  return entries;
}

/**
 * A Definition read offline from the СУМ-11 dump (ADR 0196) is checked
 * against the article the dump files under its Lemma, as a page would be.
 */
function inSumDump(
  definition: string,
  article: string | undefined,
): { outcome: Outcome; detail: string | undefined } {
  if (article === undefined)
    return { outcome: 'miss', detail: 'the СУМ-11 dump has no such article' };
  const quote = quoteOf(definition);
  return squash(plainText(article)).includes(quote)
    ? { outcome: 'ok', detail: undefined }
    : { outcome: 'miss', detail: quote };
}

/** A rewritten draft as it goes through the checks: what it is called, what was set, flagged and noted. */
interface Gated {
  readonly draft: Draft;
  readonly names: ReturnType<typeof namesOf>;
  readonly applied: string[];
  readonly flags: string[];
  readonly notes: string[];
  dropped: string | undefined;
}

/**
 * `have` first, as a draft live already is dropped whatever else it is;
 * then `forms`, setting what the dictionary answers in the draft file;
 * then the content rules and the games on the drafts as set.
 */
function rewrittenVerdicts(
  drafts: readonly Draft[],
  request: Extract<GateRequest, { mode: 'rewritten' }>,
): GateEntry[] {
  const { config, snapshot } = request;
  const gated: Gated[] = drafts.map((draft) => ({
    draft,
    names: namesOf(draft),
    applied: [],
    flags: [],
    notes: [],
    dropped: undefined,
  }));
  const liveWords = snapshot.words.filter((word) => !word.retired);
  for (const one of gated) haveCheck(one, liveWords, config.locale);
  const kept = gated.filter(({ dropped }) => dropped === undefined);
  for (const one of kept) formsCheck(one, request.suggest);
  const byFile = new Map(kept.map((one) => [one.draft.file, one]));
  const refusals = ruleRefusals({
    config,
    snapshot,
    kind: 'word',
    records: kept.map(({ draft }) => ({ fields: withoutId(draft.draft), origin: draft.file })),
    today: request.today,
  });
  for (const { origin, refusals: lines } of refusals) {
    byFile.get(origin)?.flags.push(...lines.map((line) => `check: ${line}`));
  }
  const games = draftGames({
    drafts: kept.map(({ draft }) => draft),
    live: liveWords,
    edition: request.edition,
  });
  for (const { file, problem } of games.problems) {
    const one = byFile.get(file);
    // A draft the rules refused is flagged already; the games add the reason only when they alone see it.
    if (one?.flags.length === 0) one.flags.push(`games: ${problem}`);
  }
  for (const { file, word, options } of games.words) {
    byFile.get(file)?.flags.push(...gameFlags(word, options, config.locale));
  }
  const year = request.today.getUTCFullYear();
  for (const one of kept) one.flags.push(...exampleFlags(one.draft.draft['examples'], year));
  return gated.map(({ names, applied, flags, notes, dropped }) => {
    const common = { ...names, notes, applied };
    if (dropped !== undefined) return { ...common, verdict: 'drop', reason: dropped, retry: false };
    return flags.length === 0
      ? { ...common, verdict: 'pass' }
      : { ...common, verdict: 'fix', flags };
  });
}

/**
 * A live Word with the draft's Lemma in the same part of speech is the same
 * Word: the draft is dropped «вже є». One of another part of speech is a
 * homonym, added as a separate Word, and noted.
 */
function haveCheck(one: Gated, live: readonly ContentSnapshot['words'][number][], locale: string) {
  const { draft } = one.draft;
  const lemma = one.names.lemma.toLocaleLowerCase(locale);
  if (lemma === '') return;
  const same = live.filter((word) => word.lemma.toLocaleLowerCase(locale) === lemma);
  const twin = same.find((word) => word.partOfSpeech === draft['partOfSpeech']);
  if (twin !== undefined) {
    one.dropped = `вже є: ${twin.id}`;
    return;
  }
  for (const word of same) {
    one.notes.push(
      `homonym of the live ${word.id} (${word.partOfSpeech}): added as a separate Word`,
    );
  }
}

/** Sets an unambiguous aspect or plural-only mark in the draft file; a disagreement or a doubt is a flag. */
function formsCheck(one: Gated, suggest: Suggest) {
  const action = formAction(one.draft, suggest);
  if (action === undefined) return;
  if (action.to !== 'set') {
    one.flags.push(`forms: ${action.text}`);
    return;
  }
  Object.assign(one.draft.draft, action.field);
  writeFileSync(one.draft.file, `${JSON.stringify(one.draft.draft, null, 2)}\n`);
  one.applied.push(action.text);
}

/**
 * What a reader of the games would see wrong, each with the options shown:
 * a Word «Значення слова» cannot ask, «Вгадай слово» with no options or none
 * ending like the Lemma (a wrong form field), and a primary Definition that
 * gives the Word away by its length. A Definition holding its Lemma is the
 * content rules' `definition-lemma`.
 */
function gameFlags(word: Word, options: WordGameOptions, locale: string): string[] {
  const [guessLine, meaningLine] = optionLines(options).map((line) => line.trim());
  const shown = `; ${guessLine ?? ''}; ${meaningLine ?? ''}`;
  const flags: string[] = [];
  if (options.wordMeaning === undefined)
    flags.push('«Значення слова» cannot ask it (НЕ ПИТАЄТЬСЯ)');
  const lemma = word.lemma.toLocaleLowerCase(locale);
  if (options.guessWord.length === 0) flags.push('«Вгадай слово» has no options (НЕМАЄ)');
  else if (
    // LOCAL, easy wave 30.12: the Word's own checked pool replaces these options.
    process.env['EASY_WAVE_STRICT'] !== undefined &&
    !options.guessWord.some((other) => other.toLocaleLowerCase(locale).at(-1) === lemma.at(-1))
  ) {
    flags.push(
      `no option of «Вгадай слово» ends like «${word.lemma}», so the form fields may be wrong`,
    );
  }
  const length = word.primaryDefinition.length;
  if (length < DEFINITION_LENGTH.least || length > DEFINITION_LENGTH.most) {
    flags.push(
      `the primary Definition is ${String(length)} characters, not ${String(DEFINITION_LENGTH.least)}–${String(DEFINITION_LENGTH.most)} like the collection's, so it stands out`,
    );
  }
  return flags.map((flag) => `games: ${flag}${shown}`);
}
