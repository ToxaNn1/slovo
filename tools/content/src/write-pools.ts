/**
 * The writer of Words' and Idioms' Distractor pools (spec #2615 stage 4,
 * ADR 0232): per Entry, 20 candidates from the Core's own order, a writer
 * model keeps 6 to 10 by the rules (fewer, or none, when no more are good), and the blind solver, never the writer,
 * drops each kept one that could be right either way the games ask, is silly, or twins one kept before. Fewer than 6 left: the next 20; 3 to 5 once they run out still pass.
 * Each batch leaves a drafts file for `edit` and a БУЛО / СТАЛО page for the
 * owner's «так / ні».
 *
 * Nothing is written to the content database: the approved drafts go in
 * through `edit` after the owner's yes (ADR 0146).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Idiom, Word } from '@slovo/contracts';
import { z } from 'zod';

import type { Model } from './backends';
import { costUsd, firstJsonObject, type SolverAnswer, type TokenUsage } from './blind-check';
import { escape, writtenBefore } from './write-distractors';
import type { Io } from './writes';

/** An Entry a pool is written for, or one a pool may name. */
export type PoolEntry = Word | Idiom;

/**
 * How many candidates the writer sees at a time, and the pool's bounds (ADR 0232): the windows are
 * read until the pool holds `POOL_LEAST`; once they run out, a pool of `POOL_SHORTEST` or more still
 * passes, a short pool of a small group (place names, proverbs, adverbs).
 */
export const WINDOW = 20;
export const POOL_SHORTEST = 3;
export const POOL_LEAST = 6;
export const POOL_MOST = 10;

/** The writer's rules (#2686): Edition content, so Ukrainian. */
export const POOL_WRITER_SYSTEM = `Ти редактор української гри про рідкісні слова. Гравцеві показують слово чи фразеологізм і чотири значення, або значення і чотири слова; одне правильне, три — хибні варіанти з пулу цього запису. Тобі дано запис і пронумерований список кандидатів (інші записи того самого виду). Залиш від 6 до 10 кандидатів, найкращих як хибні варіанти. Якщо добрих менше, залиш стільки, скільки є, хоч і жодного: решту доберемо з наступних кандидатів; не бери поганого, щоб набрати 6.
Правила:
1. Та сама або близька тема (час, ремесло, природа, люди…), щоб варіант не випадав із ряду.
2. Той самий тип відповіді: особа, дія, якість, ознака дії (прислівник), річ — як у запису. Для фразеологізму: значення того самого граматичного типу (дієслівне, прислівникове, іменне).
3. Ніколи синонім і ніколи майже те саме значення: такий варіант теж правильний.
4. Жоден варіант не вирізняється довжиною, суфіксом, закінченням чи стилем (книжне поруч із розмовним), щоб відповідь не видавала себе формою.
5. Кожен правдоподібний для того, хто не знає запису: людина могла б подумати, що це і є правильна відповідь.
6. Обирай лише з поданих кандидатів, за їхніми id, без повторів.
Відповідай лише JSON: {"kept":[{"id":"…","why":"коротко, чому пасує і чим відрізняється значення"}]}`;

/** One request to the writer: the asked Entry, the window of candidates, and the pool kept so far. */
export interface PoolWriterRequest {
  readonly asked: PoolEntry;
  readonly candidates: readonly PoolEntry[];
  /** The pool's survivors of earlier windows, which this window tops up. */
  readonly already?: readonly PoolEntry[];
}

/** The writer port: the real one is a model (`poolWriterOn`), the tests' a script. */
export interface PoolWriter {
  write(request: PoolWriterRequest): Promise<SolverAnswer>;
}

/** What the blind solver sees of an Entry: its text, its meaning and its extra Definitions, as the games may show them. */
export interface Shown {
  readonly id: string;
  readonly text: string;
  readonly meaning: string;
  readonly extra: readonly string[];
}

/**
 * One question to the blind solver: the asked Entry, the kept options of this
 * window, and the pool kept so far (judged before, shown only so a twin of
 * it is found); never the writer's reasons.
 */
export interface PoolSolverRequest {
  readonly asked: Shown;
  readonly options: readonly Shown[];
  readonly pool: readonly Shown[];
}

/** The blind solver port: the real one is a model (`poolSolverOn`), the tests' a script. */
export interface PoolSolver {
  ask(request: PoolSolverRequest): Promise<SolverAnswer>;
}

/** The candidates of an Entry, a window of `count` after `skip`, in the Core's order. */
export type Candidates = (asked: PoolEntry, skip: number, count: number) => readonly PoolEntry[];

const textOf = (entry: PoolEntry): string =>
  entry.kind === 'word' ? entry.lemma : entry.expression;

export const shownOf = (entry: PoolEntry): Shown => ({
  id: entry.id,
  text: textOf(entry),
  meaning: entry.primaryDefinition,
  extra: entry.extraDefinitions,
});

const lineOf = (entry: PoolEntry): string =>
  `${entry.id} · ${textOf(entry)} — ${entry.primaryDefinition}`;

/** The user message of a request: the Entry, the candidates and the pool kept so far. */
export function poolWriterPrompt(request: PoolWriterRequest): string {
  const { asked } = request;
  const lines = [
    `Запис: ${textOf(asked)}`,
    `Значення: ${asked.primaryDefinition}`,
    asked.kind === 'word'
      ? `Частина мови: ${asked.partOfSpeech}`
      : `Тип фразеологізму: ${asked.idiomType}`,
  ];
  const { already = [] } = request;
  if (already.length > 0) {
    lines.push(
      '',
      `Уже в пулі (не повторюй, доповни до ${String(POOL_LEAST)}–${String(POOL_MOST)}):`,
      ...already.map(lineOf),
    );
  }
  lines.push('', 'Кандидати:', ...request.candidates.map(lineOf));
  return lines.join('\n');
}

const WRITER_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    kept: {
      type: 'array',
      items: {
        type: 'object',
        properties: { id: { type: 'string' }, why: { type: 'string' } },
        required: ['id', 'why'],
        additionalProperties: false,
      },
    },
  },
  required: ['kept'],
  additionalProperties: false,
};

/** The writer on a model, with the rules and the answer's schema. */
export function poolWriterOn(model: Model): PoolWriter {
  return {
    write: (request) =>
      model.complete({
        system: POOL_WRITER_SYSTEM,
        prompt: poolWriterPrompt(request),
        schema: WRITER_SCHEMA,
      }),
  };
}

/**
 * The blind solver's four questions (the Distractor algorithm, step 5; ADR 0232
 * amendment, both directions), Edition content, so Ukrainian.
 */
export const POOL_SOLVER_SYSTEM = `Ти перевіряєш українську мовну гру. Пул хибних варіантів запису грає в обидва боки: гравцеві показують значення запису й просять обрати запис серед кількох; або показують запис і просять обрати його значення серед кількох. Про кожен варіант дай чотири відповіді:
1. fitsShownMeaning: чи підійшов би цей варіант (його слово чи вираз) до правильного значення запису — синонім, ширше чи вужче слово, що теж годиться?
2. fitsShownEntry: чи підійшло б значення варіанта до самого запису, зокрема до будь-якого з його додаткових значень?
3. silly: чи варіант безглуздий або з зовсім іншої теми поруч із записом, так що гравець відкине його, не знаючи відповіді?
4. Окремо twins: пари варіантів (зокрема з уже наявним пулом), що означають майже те саме; про кожну пару назви обидва id.
Сумнівний випадок — так.
Відповідай лише JSON: {"verdicts":[{"id":"…","fitsShownMeaning":true|false,"fitsShownEntry":true|false,"silly":true|false,"reason":"коротко"}],"twins":[{"one":"…","other":"…","reason":"коротко"}]}`;

const shownLine = ({ id, text, meaning, extra }: Shown): string =>
  [`${id} · ${text} — ${meaning}`, ...extra.map((each) => `    також: ${each}`)].join('\n');

export function poolSolverPrompt({ asked, options, pool }: PoolSolverRequest): string {
  const lines = [`Запис: ${asked.text}`, `Правильне значення: ${asked.meaning}`];
  if (asked.extra.length > 0) lines.push(`Додаткові значення: ${asked.extra.join(' | ')}`);
  lines.push('', 'Варіанти:', ...options.map(shownLine));
  if (pool.length > 0)
    lines.push('', 'Уже в пулі (не оцінюй, лише для пар twins):', ...pool.map(shownLine));
  return lines.join('\n');
}

const SOLVER_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    verdicts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          fitsShownMeaning: { type: 'boolean' },
          fitsShownEntry: { type: 'boolean' },
          silly: { type: 'boolean' },
          reason: { type: 'string' },
        },
        required: ['id', 'fitsShownMeaning', 'fitsShownEntry', 'silly', 'reason'],
        additionalProperties: false,
      },
    },
    twins: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          one: { type: 'string' },
          other: { type: 'string' },
          reason: { type: 'string' },
        },
        required: ['one', 'other', 'reason'],
        additionalProperties: false,
      },
    },
  },
  required: ['verdicts', 'twins'],
  additionalProperties: false,
};

/** The blind solver on a model: one call per kept window, low effort. */
export function poolSolverOn(model: Model): PoolSolver {
  return {
    ask: (request) =>
      model.complete({
        system: POOL_SOLVER_SYSTEM,
        prompt: poolSolverPrompt(request),
        schema: SOLVER_SCHEMA,
        effort: 'low',
      }),
  };
}

const WriterAnswer = z.object({
  kept: z.array(z.object({ id: z.string(), why: z.string() })),
});
const SolverAnswerSchema = z.object({
  verdicts: z.array(
    z.object({
      id: z.string(),
      fitsShownMeaning: z.boolean(),
      fitsShownEntry: z.boolean(),
      silly: z.boolean(),
      reason: z.string(),
    }),
  ),
  twins: z.array(z.object({ one: z.string(), other: z.string(), reason: z.string() })),
});

/** A kept candidate: the Entry and the writer's reason. */
export interface Kept {
  readonly entry: PoolEntry;
  readonly why: string;
}

/** A kept candidate the blind solver dropped, with its reason. */
export interface Dropped extends Kept {
  readonly reason: string;
}

/** One window: what the writer kept and what the solver dropped of it. */
export interface PoolWindow {
  readonly kept: readonly Kept[];
  readonly dropped: readonly Dropped[];
}

export type PoolResult = {
  readonly asked: PoolEntry;
  readonly windows: readonly PoolWindow[];
  readonly writerUsage: TokenUsage;
  readonly solverUsage: TokenUsage;
} & (
  | { readonly verdict: 'pass'; readonly pool: readonly Kept[] }
  | { readonly verdict: 'fail'; readonly pool: readonly Kept[] }
  | { readonly verdict: 'error'; readonly problem: string }
);

const NO_USAGE: TokenUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
const addUsage = (a: TokenUsage, b: TokenUsage): TokenUsage => ({
  input: a.input + b.input,
  output: a.output + b.output,
  cacheRead: a.cacheRead + b.cacheRead,
  cacheWrite: a.cacheWrite + b.cacheWrite,
});

interface Deps {
  readonly writer: PoolWriter;
  readonly solver: PoolSolver;
  readonly candidates: Candidates;
  /** How many windows of 20 an Entry may read before it fails; 3 when left out. */
  readonly windows?: number;
}

/** The writer's kept ones, when they are at most 10 distinct ids of the window; fewer than the pool lacks is an honest answer, topped up from the next window. */
function keptOf(text: string, window: readonly PoolEntry[]): Kept[] | undefined {
  const parsed = WriterAnswer.safeParse(firstJsonObject(text));
  if (!parsed.success) return undefined;
  const { kept } = parsed.data;
  const ids = kept.map(({ id }) => id);
  if (new Set(ids).size !== ids.length) return undefined;
  if (kept.length > POOL_MOST) return undefined;
  const found: Kept[] = [];
  for (const { id, why } of kept) {
    const entry = window.find((candidate) => candidate.id === id);
    if (entry === undefined) return undefined;
    found.push({ entry, why });
  }
  return found;
}

const thrownText = (thrown: unknown) => (thrown instanceof Error ? thrown.message : String(thrown));

/** Window by window: the writer keeps, the blind solver drops, until the pool holds 6; 3 to 5 when the windows run out. */
async function writeOne(asked: PoolEntry, deps: Deps): Promise<PoolResult> {
  const windows: PoolWindow[] = [];
  let writerUsage = NO_USAGE;
  let solverUsage = NO_USAGE;
  const pool: Kept[] = [];
  const error = (problem: string): PoolResult => ({
    asked,
    windows,
    writerUsage,
    solverUsage,
    verdict: 'error',
    problem,
  });
  for (let index = 0; index < (deps.windows ?? 3); index++) {
    const window = deps.candidates(asked, index * WINDOW, WINDOW);
    if (window.length === 0) break;
    const request: PoolWriterRequest = {
      asked,
      candidates: window,
      ...(pool.length === 0 ? {} : { already: pool.map(({ entry }) => entry) }),
    };
    let kept: Kept[] | undefined;
    let last = '';
    // A malformed answer gets the same request once more, then an error with its whole text.
    for (let attempt = 0; attempt < 2 && kept === undefined; attempt++) {
      let answer: SolverAnswer;
      try {
        answer = await deps.writer.write(request);
      } catch (thrown) {
        return error(`the writer failed: ${thrownText(thrown)}`);
      }
      writerUsage = addUsage(writerUsage, answer.usage);
      last = answer.text;
      kept = keptOf(answer.text, window);
    }
    if (kept === undefined)
      return error(`the writer's answer is not the kept ids asked for: ${last}`);
    // A window the writer kept nothing of has nothing to ask the solver about.
    if (kept.length === 0) {
      windows.push({ kept, dropped: [] });
      continue;
    }
    let solved: z.infer<typeof SolverAnswerSchema>;
    try {
      const answer = await deps.solver.ask({
        asked: shownOf(asked),
        options: kept.map(({ entry }) => shownOf(entry)),
        pool: pool.map(({ entry }) => shownOf(entry)),
      });
      solverUsage = addUsage(solverUsage, answer.usage);
      const parsed = SolverAnswerSchema.safeParse(firstJsonObject(answer.text));
      if (!parsed.success)
        return error(`the solver's answer is not the JSON asked for: ${answer.text}`);
      solved = parsed.data;
    } catch (thrown) {
      return error(`the solver failed: ${thrownText(thrown)}`);
    }
    const dropped: Dropped[] = [];
    for (const each of kept) {
      const verdict = solved.verdicts.find(({ id }) => id === each.entry.id);
      // An option the solver gave no verdict on is not known to be wrong, so it is dropped.
      if (verdict === undefined) dropped.push({ ...each, reason: 'the solver gave no verdict' });
      else if (verdict.fitsShownMeaning || verdict.fitsShownEntry || verdict.silly)
        dropped.push({ ...each, reason: verdict.reason });
      else {
        // Of two that mean nearly the same, the one kept first stays: one already in the pool, or earlier in this window.
        const twin = solved.twins.find(
          ({ one, other }) =>
            (one === each.entry.id && pool.some(({ entry }) => entry.id === other)) ||
            (other === each.entry.id && pool.some(({ entry }) => entry.id === one)),
        );
        if (twin === undefined) pool.push(each);
        else dropped.push({ ...each, reason: twin.reason });
      }
    }
    windows.push({ kept, dropped });
    if (pool.length >= POOL_LEAST) {
      return {
        asked,
        windows,
        writerUsage,
        solverUsage,
        verdict: 'pass',
        pool: pool.slice(0, POOL_MOST),
      };
    }
  }
  if (pool.length >= POOL_SHORTEST)
    return { asked, windows, writerUsage, solverUsage, verdict: 'pass', pool };
  return { asked, windows, writerUsage, solverUsage, verdict: 'fail', pool };
}

/** Writes a pool for each Entry, `concurrency` at a time. */
export async function writePools(
  entries: readonly PoolEntry[],
  deps: Deps & { concurrency?: number; onResult?: (result: PoolResult) => void },
): Promise<PoolResult[]> {
  const results: PoolResult[] = Array.from({ length: entries.length });
  let next = 0;
  const worker = async () => {
    while (next < entries.length) {
      const index = next++;
      const entry = entries[index];
      if (entry === undefined) continue;
      const result = await writeOne(entry, deps);
      results[index] = result;
      deps.onResult?.(result);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, deps.concurrency ?? 4) }, worker));
  return results;
}

/** The drafts of a batch: each passed Entry with its new pool, in the order kept, and the day it was checked. */
export function poolDraftsOf(
  results: readonly PoolResult[],
  checkedOn: string,
): Record<string, unknown>[] {
  return results.flatMap((result) =>
    result.verdict === 'pass'
      ? [
          {
            ...result.asked,
            distractorIds: result.pool.map(({ entry }) => entry.id),
            distractorsCheckedOn: checkedOn,
          },
        ]
      : [],
  );
}

interface Models {
  readonly writerModel: string;
  readonly solverModel: string;
}

const tokens = (usage: TokenUsage, model: string): string => {
  const cost = costUsd(usage, model);
  return [
    `${String(usage.input + usage.cacheRead + usage.cacheWrite)} in, ${String(usage.output)} out,`,
    cost === undefined ? `no price for ${model}` : `about $${cost.toFixed(4)}`,
  ].join(' ');
};

/** One line per batch: the verdicts, then each model's tokens and cost. */
export function poolBatchLine(
  name: string,
  results: readonly PoolResult[],
  models: Models,
): string {
  const count = (verdict: PoolResult['verdict']) =>
    results.filter((result) => result.verdict === verdict).length;
  const total = (pick: (result: PoolResult) => TokenUsage) =>
    results.map(pick).reduce(addUsage, NO_USAGE);
  return [
    `batch ${name}: ${String(results.length)} written: ${String(count('pass'))} pass, ${String(count('fail'))} fail, ${String(count('error'))} error;`,
    `writer ${tokens(
      total((result) => result.writerUsage),
      models.writerModel,
    )};`,
    `solver ${tokens(
      total((result) => result.solverUsage),
      models.solverModel,
    )}`,
  ].join(' ');
}

const item = (entry: PoolEntry, note?: string) =>
  `<li><b>${escape(textOf(entry))}</b> <span class="muted">${escape(entry.id)}</span> — ${escape(entry.primaryDefinition)}${
    note === undefined ? '' : `<br><span class="why">${escape(note)}</span>`
  }</li>`;

/** The БУЛО / СТАЛО page of a batch, numbered for the owner's «так / ні». */
export function poolHtmlPage(
  name: string,
  results: readonly PoolResult[],
  models: Models,
  byId: ReadonlyMap<string, PoolEntry>,
): string {
  const items = results.map((result, index) => {
    const { asked } = result;
    const before = asked.distractorIds ?? [];
    const after = result.verdict === 'error' ? [] : result.pool;
    const dropped = result.windows.flatMap((window) => window.dropped);
    const cost =
      (costUsd(result.writerUsage, models.writerModel) ?? 0) +
      (costUsd(result.solverUsage, models.solverModel) ?? 0);
    return `<section class="item ${result.verdict}">
<h2>${String(index + 1)}. ${escape(textOf(asked))} · <span class="verdict">${result.verdict.toUpperCase()}</span></h2>
<p class="meaning">${escape(asked.primaryDefinition)}</p>
${result.verdict === 'error' ? `<p class="why">${escape(result.problem)}</p>` : ''}
<div class="pair">
<div><h3>БУЛО</h3>${
      before.length === 0
        ? '<p class="muted">пулу немає</p>'
        : `<ul>${before
            .map((id) => {
              const entry = byId.get(id);
              return entry === undefined ? `<li>${escape(id)}</li>` : item(entry);
            })
            .join('')}</ul>`
    }</div>
<div><h3>СТАЛО</h3><ul>${after.map(({ entry, why }) => item(entry, why)).join('')}</ul></div>
</div>
<details><summary>Відкинув сліпий розв’язувач: ${String(dropped.length)}; вікон: ${String(result.windows.length)}; $${cost.toFixed(4)}</summary><ul>${dropped
      .map(({ entry, reason }) => item(entry, reason))
      .join('')}</ul></details>
</section>`;
  });
  return `<!doctype html>
<html lang="uk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Пули дистракторів, пакет ${escape(name)}</title>
<style>
:root { --bg: #fff; --fg: #1b1b1b; --muted: #6b6b6b; --line: #ddd; --pass: #1d7a3a; --fail: #b3261e; }
@media (prefers-color-scheme: dark) { :root { --bg: #161616; --fg: #ececec; --muted: #a0a0a0; --line: #333; --pass: #6fd08c; --fail: #ff8a80; } }
body { background: var(--bg); color: var(--fg); font: 16px/1.5 system-ui, sans-serif; margin: 0 auto; max-width: 860px; padding: 16px; }
.item { border-top: 1px solid var(--line); padding: 8px 0 16px; }
.pass .verdict { color: var(--pass); } .fail .verdict, .error .verdict { color: var(--fail); }
.pair { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); }
.muted, .why, summary { color: var(--muted); font-size: 14px; }
.meaning { font-size: 18px; }
</style></head><body>
<h1>Пули дистракторів: БУЛО / СТАЛО, пакет ${escape(name)}</h1>
<p>${escape(poolBatchLine(name, results, models))}</p>
${items.join('\n')}
</body></html>
`;
}

/**
 * `write-pools` past its guards: the Entries, batch by batch, each batch's
 * drafts file and page in `out`, rewritten after every finished Entry so a
 * stopped run keeps them, and its line; an Entry already in a batch file of
 * `out` (a resumed run) is skipped first, and the new batches number on after
 * the old; exit 1 when any Entry gives an error. `known` names the Entries a
 * pool before may hold, for the page.
 */
export async function writePoolsCommand(
  entries: readonly PoolEntry[],
  options: Deps &
    Models & {
      batch: number;
      out: string;
      io: Io;
      concurrency?: number;
      known?: readonly PoolEntry[];
      /** The day of the run, an ISO date, that each drafted pool carries as its `distractorsCheckedOn`. */
      checkedOn: string;
    },
): Promise<number> {
  const before = writtenBefore(options.out);
  if (before.kind === 'problem') {
    options.io.problem(before.problem);
    return 1;
  }
  const todo = entries.filter((entry) => {
    const file = before.files.get(entry.id);
    if (file !== undefined) options.io.print(`${entry.id}: skipped, already in ${file}`);
    return file === undefined;
  });
  const byId = new Map(
    [...(options.known ?? []), ...entries].map((entry) => [entry.id, entry] as const),
  );
  mkdirSync(options.out, { recursive: true });
  let failed = false;
  const size = Math.max(1, options.batch);
  for (let start = 0; start < todo.length; start += size) {
    const name = String(before.last + start / size + 1).padStart(2, '0');
    const save = (results: readonly PoolResult[]) => {
      writeFileSync(
        join(options.out, `batch-${name}.json`),
        `${JSON.stringify(poolDraftsOf(results, options.checkedOn), null, 2)}\n`,
      );
      writeFileSync(
        join(options.out, `batch-${name}.html`),
        poolHtmlPage(name, results, options, byId),
      );
    };
    const finished: PoolResult[] = [];
    const results = await writePools(todo.slice(start, start + size), {
      ...options,
      onResult: (result) => {
        finished.push(result);
        save(finished);
        options.io.problem(`${result.asked.id}: ${result.verdict}`);
      },
    });
    failed ||= results.some((result) => result.verdict === 'error');
    save(results);
    options.io.print(poolBatchLine(name, results, options));
  }
  options.io.print(`Drafts and pages: ${options.out}`);
  return failed ? 1 : 0;
}
