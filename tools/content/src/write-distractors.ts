/**
 * The writer of Corrections' own Distractors (spec #2615, stage 3): a writer
 * model writes three, the blind solver checks them (./blind-check.ts), and a
 * set that fails is rewritten with the verdict, up to `rounds` times. Each
 * batch leaves a drafts file, which `blind-check --drafts` and `edit` read,
 * and a БУЛО / СТАЛО page for the owner's «так / ні».
 *
 * Nothing is written to the content database: the approved drafts go in
 * through `edit` after the owner's yes (ADR 0146).
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { CorrectionTypeSchema, parseStandardExample, type CorrectionType } from '@slovo/contracts';
import { z } from 'zod';

import type { Model } from './backends';
import {
  blindCheck,
  blindQuestion,
  inCaseOf,
  costUsd,
  firstJsonObject,
  OUTCOME_LABELS,
  TEST_LABELS,
  type BlindQuestion,
  type CheckedResult,
  type Random,
  type Solver,
  type SolverAnswer,
  type TokenUsage,
} from './blind-check';
import type { Io } from './writes';

/** The owner's writer prompt (08.12) with the lessons of the pilot (#2625): Edition content, so Ukrainian. */
export const WRITER_SYSTEM = `Ти редактор української мовної гри «Обери правильне». Гравець бачить речення з ненормативним словом чи зворотом і обирає з 4 варіантів літературну заміну. Напиши рівно 3 НЕПРАВИЛЬНІ варіанти (дистрактори).
Правила:
1. Кожен варіант природно звучить у стандартному реченні на місці виділеної форми і стоїть у тій самій граматичній формі (відмінок, число, рід, час), що й правильна відповідь.
2. Але кожен означає НЕ те, що ненормативне слово: підставлений у речення, він змінює зміст.
3. Жоден варіант не може бути ще одним літературним відповідником (синонімом правильної відповіді чи будь-якого зі списку відповідників), бо тоді він теж правильний.
4. По одному варіанту кожного типу: (misunderstanding) хибне розуміння ненормативного слова — те, що людина могла б подумати, не знаючи його значення; (same-situation) слово з тієї самої ситуації чи теми, але з іншим значенням; (neutral) нейтральне, доречне в реченні слово.
5. Ніяких вигаданих, рідкісних, кумедних чи схожих лише звучанням слів; ніяких очевидно безглуздих варіантів. Варіанти приблизно тієї ж довжини й складності, що правильна відповідь: не довші за неї помітно, без зайвих слів.
6. Стандартне речення не повинно саме підказувати відповідь: якщо контекст речення вказує на правильну відповідь (наприклад, хто зазвичай отримує рушник), кожен варіант мусить пасувати до цього контексту так само добре, як правильна відповідь.
7. Пиши варіанти з малої літери, як літературні відповідники (власні назви — як завжди); регістр у реченні ставить гра.
8. Апостроф пиши лише як ʼ (U+02BC), не ' і не ’.
9. Коли правильна відповідь — одне слово, жоден варіант не має пропусків «…»: лише цілі слова.
10. Жоден варіант не може бути майже тим самим, що правильна відповідь, з одним доданим чи зміненим словом («щоб не» поруч із «щоб»).
11. Жоден варіант не може бути помітно коротшим за правильну відповідь: поруч із «доти» не годяться «там», «тут», «тихо».
12. Не повторюй жодного варіанта зі старого набору виправлення, якщо його дано: напиши нові.
Відповідай лише JSON: {"distractors":[{"text":"…","type":"misunderstanding|same-situation|neutral","why":"коротко, чим відрізняється значення"}]}`;

export const DISTRACTOR_TYPES = ['misunderstanding', 'same-situation', 'neutral'] as const;
export type DistractorType = (typeof DISTRACTOR_TYPES)[number];

/** A Distractor as the writer gives it: its text, its type and why its meaning differs. */
export interface Written {
  readonly text: string;
  readonly type: DistractorType;
  readonly why: string;
}

/** What failed in the previous round: its Distractors and each reason, for the rewrite. */
export interface Feedback {
  readonly distractors: readonly Written[];
  readonly problems: readonly string[];
}

/** One request to the writer: the Correction, and on a rewrite the verdict of the last set. */
export interface WriterRequest {
  readonly question: BlindQuestion;
  readonly nonStandardForm: string;
  readonly standardSentence: string;
  readonly standardEquivalents: readonly string[];
  readonly explanation: string;
  /** The Correction's own Distractors so far, which the new set must not repeat. */
  readonly oldSet?: readonly string[];
  readonly feedback?: Feedback;
}

/** The writer port: the real one is a model (`writerOn`), the tests' a script. */
export interface Writer {
  write(request: WriterRequest): Promise<SolverAnswer>;
}

/** The user message of a request: the Correction, and on a rewrite why the last set failed. */
export function writerPrompt(request: WriterRequest): string {
  const lines = [
    `Речення з ненормативною формою: ${request.question.sentence}`,
    `Ненормативна форма: ${request.question.nonStandardPart} (словникова: ${request.nonStandardForm})`,
    `Стандартне речення: ${request.standardSentence}`,
    `Правильна відповідь, як у реченні: ${request.question.standardForm}`,
    `Усі літературні відповідники: ${request.standardEquivalents.join('; ')}`,
    `Пояснення: ${request.explanation}`,
  ];
  if (request.oldSet !== undefined && request.oldSet.length > 0) {
    lines.push(`Старий набір: ${request.oldSet.join('; ')}`);
  }
  const { feedback } = request;
  if (feedback !== undefined) {
    lines.push(
      '',
      'Попередні варіанти не пройшли сліпу перевірку; напиши нові 3, уникаючи цих вад:',
      ...feedback.distractors.map(({ text, type }) => `- «${text}» (${type})`),
      'Що їх видало:',
      ...feedback.problems.map((problem) => `- ${problem}`),
    );
  }
  return lines.join('\n');
}

const WRITER_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    distractors: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          text: { type: 'string' },
          type: { type: 'string', enum: [...DISTRACTOR_TYPES] },
          why: { type: 'string' },
        },
        required: ['text', 'type', 'why'],
        additionalProperties: false,
      },
    },
  },
  required: ['distractors'],
  additionalProperties: false,
};

/** The writer on a model, with the owner's prompt and the answer's schema. */
export function writerOn(model: Model): Writer {
  return {
    write: (request) =>
      model.complete({
        system: WRITER_SYSTEM,
        prompt: writerPrompt(request),
        schema: WRITER_SCHEMA,
      }),
  };
}

const WriterAnswer = z.object({
  distractors: z
    .array(
      z.object({ text: z.string().trim().min(1), type: z.enum(DISTRACTOR_TYPES), why: z.string() }),
    )
    .length(3),
});

/** Every apostrophe written as ʼ (U+02BC), as the base writes it. */
export function withBaseApostrophe(text: string): string {
  return text.replace(/['\u2019]/gu, '\u02BC');
}

const same = (a: string, b: string) => a.toLocaleLowerCase('uk') === b.toLocaleLowerCase('uk');

/** What makes a set wrong before any solver reads it: the writer's own rules 3 and 4. */
function ruleProblems(set: readonly Written[], request: WriterRequest): string[] {
  const problems: string[] = [];
  set.forEach(({ text }, index) => {
    if (same(text, request.question.standardForm)) {
      problems.push(`«${text}» — це сама правильна відповідь.`);
    } else if (request.standardEquivalents.some((equivalent) => same(text, equivalent))) {
      problems.push(`«${text}» — ще один літературний відповідник, тобто теж правильна відповідь.`);
    }
    if (set.findIndex((other) => same(other.text, text)) < index) {
      problems.push(`«${text}» повторюється.`);
    }
  });
  if (new Set(set.map(({ type }) => type)).size !== DISTRACTOR_TYPES.length) {
    problems.push('Потрібно по одному варіанту кожного типу.');
  }
  return problems;
}

/** The lines the writer gets for a set the blind solver failed, its hints too. */
function blindProblems(result: CheckedResult): string[] {
  return [
    ...result.outcomes
      .filter((outcome) => outcome.outcome !== 'pass' && outcome.test !== 'distractorAlone')
      .map((outcome) => `${TEST_LABELS[outcome.test]}: ${outcome.detail}`),
    ...result.rejected.map(
      ({ distractor, reason }) =>
        `${TEST_LABELS.distractorAlone}: «${distractor}» could be right: ${reason}`,
    ),
  ];
}

/** One write of a set and its check. */
export type Round =
  | {
      readonly distractors: readonly Written[];
      readonly check: 'rules';
      readonly problems: readonly string[];
    }
  | {
      readonly distractors: readonly Written[];
      readonly check: 'blind';
      readonly result: CheckedResult;
    };

/** A Correction to write for, with the record its draft is made from. */
export interface Target {
  readonly record: Record<string, unknown>;
  readonly before: readonly string[] | undefined;
  readonly request: WriterRequest;
}

export type WriteResult = {
  readonly target: Target;
  readonly rounds: readonly Round[];
  readonly writerUsage: TokenUsage;
  readonly solverUsage: TokenUsage;
} & (
  { readonly verdict: 'pass' | 'fail' } | { readonly verdict: 'error'; readonly problem: string }
);

const NO_USAGE: TokenUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
const addUsage = (a: TokenUsage, b: TokenUsage): TokenUsage => ({
  input: a.input + b.input,
  output: a.output + b.output,
  cacheRead: a.cacheRead + b.cacheRead,
  cacheWrite: a.cacheWrite + b.cacheWrite,
});

interface Deps {
  readonly writer: Writer;
  readonly solver: Solver;
  readonly random: Random;
  readonly rounds: number;
}

/** Write → blind check → rewrite the failures, up to `rounds` rewrites. */
async function writeOne(
  target: Target,
  { writer, solver, random, rounds }: Deps,
): Promise<WriteResult> {
  const done: Round[] = [];
  let writerUsage = NO_USAGE;
  let solverUsage = NO_USAGE;
  let feedback: Feedback | undefined;
  const error = (problem: string): WriteResult => ({
    target,
    rounds: done,
    writerUsage,
    solverUsage,
    verdict: 'error',
    problem,
  });
  for (let round = 0; round <= rounds; round++) {
    const request = feedback === undefined ? target.request : { ...target.request, feedback };
    let answer: SolverAnswer;
    try {
      answer = await writer.write(request);
    } catch (thrown) {
      return error(
        `the writer failed: ${thrown instanceof Error ? thrown.message : String(thrown)}`,
      );
    }
    writerUsage = addUsage(writerUsage, answer.usage);
    let parsed = parseWriterAnswer(answer.text);
    if (parsed === undefined) {
      // A malformed answer gets the same request once more, then an error with its whole text.
      try {
        answer = await writer.write(request);
      } catch (thrown) {
        return error(
          `the writer failed: ${thrown instanceof Error ? thrown.message : String(thrown)}`,
        );
      }
      writerUsage = addUsage(writerUsage, answer.usage);
      parsed = parseWriterAnswer(answer.text);
    }
    if (parsed === undefined) {
      return error(`the writer's answer is not the JSON asked for: ${answer.text}`);
    }
    const set = parsed.map((written) => ({
      ...written,
      text: inCaseOf(
        withBaseApostrophe(written.text),
        target.request.standardEquivalents[0] ?? written.text,
      ),
    }));
    const problems = ruleProblems(set, target.request);
    if (problems.length > 0) {
      done.push({ distractors: set, check: 'rules', problems });
      feedback = { distractors: set, problems };
      continue;
    }
    const [first, second, third] = set;
    const inCase = (text: string) => inCaseOf(text, target.request.question.standardForm);
    if (first === undefined || second === undefined || third === undefined) continue;
    const run = await blindCheck(
      [
        {
          ...target.request.question,
          distractors: [inCase(first.text), inCase(second.text), inCase(third.text)],
        },
      ],
      { solver, random, concurrency: 1 },
    );
    solverUsage = addUsage(solverUsage, run.usage);
    const [result] = run.results;
    if (result === undefined) return error('the blind check gave no result');
    if (result.verdict === 'error') return error(`the blind check failed: ${result.problem}`);
    done.push({ distractors: set, check: 'blind', result });
    if (result.verdict === 'pass') {
      return { target, rounds: done, writerUsage, solverUsage, verdict: 'pass' };
    }
    feedback = { distractors: set, problems: blindProblems(result) };
  }
  return { target, rounds: done, writerUsage, solverUsage, verdict: 'fail' };
}

function parseWriterAnswer(text: string): Written[] | undefined {
  const parsed = WriterAnswer.safeParse(firstJsonObject(text));
  return parsed.success ? parsed.data.distractors : undefined;
}

/** The record as it came, its fields in their order, for its draft. */
const AnyRecord = z.record(z.string(), z.unknown());

const IncomingTarget = z.object({
  nonStandardForm: z.string().min(1),
  standardEquivalents: z.array(z.string().min(1)).min(1),
  explanation: z.string().min(1),
  examplePair: z.object({ standard: z.string().min(1) }),
  distractors: z.array(z.string()).optional(),
});

/** A record as the writer needs it; a problem, said why, when it does not parse. */
export function writeTarget(
  record: unknown,
  origin: string,
): { kind: 'target'; target: Target } | { kind: 'problem'; problem: string } {
  const question = blindQuestion(record, origin);
  if (question.kind === 'problem') return question;
  const parsed = IncomingTarget.safeParse(record);
  if (!parsed.success) {
    return { kind: 'problem', problem: `${origin}: ${z.prettifyError(parsed.error)}` };
  }
  const standard = parseStandardExample(parsed.data.examplePair.standard);
  if (standard.kind === 'broken')
    return { kind: 'problem', problem: `${origin}: ${standard.problem}` };
  return {
    kind: 'target',
    target: {
      record: AnyRecord.parse(record),
      before: parsed.data.distractors,
      request: {
        question: question.question,
        nonStandardForm: parsed.data.nonStandardForm,
        standardSentence: standard.segments.map((segment) => segment.text).join(''),
        standardEquivalents: parsed.data.standardEquivalents,
        explanation: parsed.data.explanation,
        ...(parsed.data.distractors === undefined ? {} : { oldSet: parsed.data.distractors }),
      },
    },
  };
}

/** Writes for each target, `concurrency` at a time. */
export async function writeDistractors(
  targets: readonly Target[],
  deps: Deps & { concurrency?: number; onResult?: (result: WriteResult) => void },
): Promise<WriteResult[]> {
  const results: WriteResult[] = Array.from({ length: targets.length });
  let next = 0;
  const worker = async () => {
    while (next < targets.length) {
      const index = next++;
      const target = targets[index];
      if (target === undefined) continue;
      const result = await writeOne(target, deps);
      results[index] = result;
      deps.onResult?.(result);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, deps.concurrency ?? 4) }, worker));
  return results;
}

const lastSet = (result: WriteResult): readonly Written[] | undefined =>
  result.rounds.at(-1)?.distractors;

const tokens = (usage: TokenUsage, model: string): string => {
  const cost = costUsd(usage, model);
  return [
    `${String(usage.input + usage.cacheRead + usage.cacheWrite)} in, ${String(usage.output)} out,`,
    cost === undefined ? `no price for ${model}` : `about $${cost.toFixed(4)}`,
  ].join(' ');
};

const total = (results: readonly WriteResult[], pick: (result: WriteResult) => TokenUsage) =>
  results.map(pick).reduce(addUsage, NO_USAGE);

/** One line per batch: the verdicts, then each model's tokens and cost. */
export function batchLine(
  name: string,
  results: readonly WriteResult[],
  { writerModel, solverModel }: { writerModel: string; solverModel: string },
): string {
  const count = (verdict: WriteResult['verdict']) =>
    results.filter((result) => result.verdict === verdict).length;
  return [
    `batch ${name}: ${String(results.length)} written: ${String(count('pass'))} pass, ${String(count('fail'))} fail, ${String(count('error'))} error;`,
    `writer ${tokens(
      total(results, (result) => result.writerUsage),
      writerModel,
    )};`,
    `solver ${tokens(
      total(results, (result) => result.solverUsage),
      solverModel,
    )}`,
  ].join(' ');
}

/**
 * The drafts of a batch: each record with its last set, an error left out; a passed one also
 * with the day it was checked (ADR 0232).
 */
export function draftsOf(
  results: readonly WriteResult[],
  checkedOn: string,
): Record<string, unknown>[] {
  return results.flatMap((result) => {
    const set = lastSet(result);
    if (result.verdict === 'error' || set === undefined) return [];
    const distractors = set.map(({ text }) => text);
    return [
      result.verdict === 'pass'
        ? { ...result.target.record, distractors, distractorsCheckedOn: checkedOn }
        : { ...result.target.record, distractors },
    ];
  });
}

export const escape = (text: string): string =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

function verdictLines(result: WriteResult): string[] {
  if (result.verdict === 'error') return [`error: ${result.problem}`];
  const last = result.rounds.at(-1);
  if (last === undefined) return [];
  if (last.check === 'rules') return [...last.problems];
  return [
    ...last.result.outcomes.map(
      ({ test, outcome, detail }) => `${TEST_LABELS[test]}: ${OUTCOME_LABELS[outcome]}, ${detail}`,
    ),
    ...last.result.rejected.map(({ distractor, reason }) => `rejected «${distractor}»: ${reason}`),
  ];
}

/** The БУЛО / СТАЛО page of a batch, numbered for the owner's «так / ні». */
export function htmlPage(
  name: string,
  results: readonly WriteResult[],
  models: { writerModel: string; solverModel: string },
): string {
  const items = results.map((result, index) => {
    const { request, before } = result.target;
    const after = lastSet(result) ?? [];
    const cost =
      (costUsd(result.writerUsage, models.writerModel) ?? 0) +
      (costUsd(result.solverUsage, models.solverModel) ?? 0);
    return `<section class="item ${result.verdict}">
<h2>${String(index + 1)}. ${escape(request.question.id)} · <span class="verdict">${result.verdict.toUpperCase()}</span></h2>
<p class="sentence">${escape(request.question.sentence)}</p>
<p>Правильна відповідь: <b>${escape(request.question.standardForm)}</b></p>
<div class="pair">
<div><h3>БУЛО</h3>${
      before === undefined
        ? '<p class="muted">своїх дистракторів немає</p>'
        : `<ul>${before.map((text) => `<li>${escape(text)}</li>`).join('')}</ul>`
    }</div>
<div><h3>СТАЛО</h3><ul>${after
      .map(
        ({ text, type, why }) =>
          `<li><b>${escape(text)}</b> <span class="type">${escape(type)}</span><br><span class="why">${escape(why)}</span></li>`,
      )
      .join('')}</ul></div>
</div>
<details><summary>Перевірка, раундів: ${String(result.rounds.length)}, $${cost.toFixed(4)}</summary><ul>${verdictLines(
      result,
    )
      .map((line) => `<li>${escape(line)}</li>`)
      .join('')}</ul></details>
</section>`;
  });
  return `<!doctype html>
<html lang="uk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Дистрактори, пакет ${escape(name)}</title>
<style>
:root { --bg: #fff; --fg: #1b1b1b; --muted: #6b6b6b; --line: #ddd; --pass: #1d7a3a; --fail: #b3261e; }
@media (prefers-color-scheme: dark) { :root { --bg: #161616; --fg: #ececec; --muted: #a0a0a0; --line: #333; --pass: #6fd08c; --fail: #ff8a80; } }
body { background: var(--bg); color: var(--fg); font: 16px/1.5 system-ui, sans-serif; margin: 0 auto; max-width: 860px; padding: 16px; }
.item { border-top: 1px solid var(--line); padding: 8px 0 16px; }
.pass .verdict { color: var(--pass); } .fail .verdict, .error .verdict { color: var(--fail); }
.pair { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); }
.type, .muted, .why, summary { color: var(--muted); font-size: 14px; }
.sentence { font-size: 18px; }
</style></head><body>
<h1>Дистрактори виправлень: БУЛО / СТАЛО, пакет ${escape(name)}</h1>
<p>${escape(batchLine(name, results, models))}</p>
${items.join('\n')}
</body></html>
`;
}

/**
 * The Correction Types no own Distractors are written for, each with why:
 * the server refuses them on a stress trap. An anglicism gets its own (#2625).
 */
const SKIPPED_TYPES: Readonly<Partial<Record<CorrectionType, string>>> = {
  wrongStress: 'a stress trap (wrongStress): the server refuses own Distractors on it',
};

const Typed = z.object({ correctionType: CorrectionTypeSchema });
const WithId = z.object({ id: z.string() });

/** Why a record is skipped before any model is asked, or undefined when it is written for. */
function skipReason(record: unknown): string | undefined {
  const typed = Typed.safeParse(record);
  return typed.success ? SKIPPED_TYPES[typed.data.correctionType] : undefined;
}

const BATCH_FILE = /^batch-(\d+)\.json$/u;
const DoneDrafts = z.array(z.object({ id: z.string() }).loose());

/** The batch files already in `out`: each written id with its file, and the last batch number. */
export function writtenBefore(
  out: string,
):
  | { kind: 'done'; files: Map<string, string>; last: number }
  | { kind: 'problem'; problem: string } {
  const files = new Map<string, string>();
  let last = 0;
  if (!existsSync(out)) return { kind: 'done', files, last };
  for (const file of readdirSync(out).sort()) {
    const number = BATCH_FILE.exec(file)?.[1];
    if (number === undefined) continue;
    let json: unknown;
    try {
      json = JSON.parse(readFileSync(join(out, file), 'utf8'));
    } catch {
      json = undefined;
    }
    const parsed = DoneDrafts.safeParse(json);
    if (!parsed.success) {
      return { kind: 'problem', problem: `${join(out, file)}: not a drafts file to resume from` };
    }
    for (const { id } of parsed.data) files.set(id, file);
    last = Math.max(last, Number(number));
  }
  return { kind: 'done', files, last };
}

/**
 * `write-distractors` past its guards: the targets, batch by batch, each
 * batch's drafts file and page in `out`, rewritten after every finished
 * Correction so a stopped run keeps them, and its line; a stress trap and a
 * Correction already in a batch file of `out` (a resumed run) are skipped
 * first, one line each, and the new batches number on after the old; exit 1
 * when a record does not parse or any Correction gives an error.
 */
export async function writeDistractorsCommand(
  inputs: readonly { record: unknown; origin: string }[],
  options: Deps & {
    writerModel: string;
    solverModel: string;
    batch: number;
    out: string;
    io: Io;
    concurrency?: number;
    /** The day of the run, an ISO date, that each passed draft carries as its `distractorsCheckedOn`. */
    checkedOn: string;
  },
): Promise<number> {
  const before = writtenBefore(options.out);
  if (before.kind === 'problem') {
    options.io.problem(before.problem);
    return 1;
  }
  const targets: Target[] = [];
  const problems: string[] = [];
  for (const { record, origin } of inputs) {
    const withId = WithId.safeParse(record);
    const id = withId.success ? withId.data.id : origin;
    const skipped = skipReason(record);
    if (skipped !== undefined) {
      options.io.print(`${id}: skipped, ${skipped}`);
      continue;
    }
    const file = withId.success ? before.files.get(withId.data.id) : undefined;
    if (file !== undefined) {
      options.io.print(`${id}: skipped, already in ${file}`);
      continue;
    }
    const parsed = writeTarget(record, origin);
    if (parsed.kind === 'target') targets.push(parsed.target);
    else problems.push(parsed.problem);
  }
  for (const problem of problems) options.io.problem(problem);
  if (problems.length > 0) return 1;
  mkdirSync(options.out, { recursive: true });
  let failed = false;
  const size = Math.max(1, options.batch);
  for (let start = 0; start < targets.length; start += size) {
    const name = String(before.last + start / size + 1).padStart(2, '0');
    const save = (results: readonly WriteResult[]) => {
      writeFileSync(
        join(options.out, `batch-${name}.json`),
        `${JSON.stringify(draftsOf(results, options.checkedOn), null, 2)}\n`,
      );
      writeFileSync(join(options.out, `batch-${name}.html`), htmlPage(name, results, options));
    };
    const finished: WriteResult[] = [];
    const results = await writeDistractors(targets.slice(start, start + size), {
      ...options,
      onResult: (result) => {
        finished.push(result);
        save(finished);
        options.io.problem(`${result.target.request.question.id}: ${result.verdict}`);
      },
    });
    failed ||= results.some((result) => result.verdict === 'error');
    save(results);
    options.io.print(batchLine(name, results, options));
  }
  options.io.print(`Drafts and pages: ${options.out}`);
  return failed ? 1 : 0;
}
