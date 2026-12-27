/**
 * The blind solver (spec #2615, stage 2): a language model that did not write
 * a Correction's own Distractors (ADR 0228) answers four tests on them, so a
 * question that is easy to guess, or a Distractor that is also a right
 * replacement, shows before a reader meets it.
 *
 * a. options only, on three shuffles: picking the standard form 2 times of 3
 *    or more is a hint, as the options alone give it away;
 * b. the standard sentence with a gap and the four options: a pick of the
 *    standard form with confidence 0.8 or more is a hint;
 * c. each Distractor alone with the full question: "could this be the right
 *    replacement?" A yes rejects that Distractor;
 * d. the full question: a miss of the standard form flags the question.
 *
 * Only c and d fail a Correction. A solver that knows the norm finds the
 * standard form in a and b whatever the Distractors are, so a hit there is
 * reported and rejects nothing.
 *
 * The solver is a port; answers are JSON, parsed once here where they enter.
 * Nothing is written anywhere but the report.
 */
import { parseNonStandardExample, parseStandardExample } from '@slovo/contracts';
import { z } from 'zod';

/** The owner's table: the writer of Corrections' own Distractors and the model that checks them. */
export const WRITER_MODEL = 'claude-opus-5-6';
export const SOLVER_MODEL = 'claude-sonnet-5-6';

export interface TokenUsage {
  readonly input: number;
  readonly output: number;
  readonly cacheRead: number;
  readonly cacheWrite: number;
}

const NO_USAGE: TokenUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

const addUsage = (a: TokenUsage, b: TokenUsage): TokenUsage => ({
  input: a.input + b.input,
  output: a.output + b.output,
  cacheRead: a.cacheRead + b.cacheRead,
  cacheWrite: a.cacheWrite + b.cacheWrite,
});

/** Dollars per million tokens; a 5-minute cache write costs 1.25× input. */
const PRICES: Readonly<Record<string, Readonly<Record<keyof TokenUsage, number>>>> = {
  'claude-sonnet-5-6': { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  'claude-opus-5-6': { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
};

/** What the tokens cost on the model, in dollars; undefined for a model with no price here. */
export function costUsd(usage: TokenUsage, model: string): number | undefined {
  const price = PRICES[model];
  if (price === undefined) return undefined;
  return (
    (usage.input * price.input +
      usage.output * price.output +
      usage.cacheRead * price.cacheRead +
      usage.cacheWrite * price.cacheWrite) /
    1_000_000
  );
}

/** A Correction as the solver's questions need it. */
export interface BlindItem {
  readonly id: string;
  /** The form the standard sentence marks: the right option of a Round. */
  readonly standardForm: string;
  readonly distractors: readonly [string, string, string];
  /** The example sentence with the non-standard form, marks taken out. */
  readonly sentence: string;
  /** The part of that sentence that is non-standard. */
  readonly nonStandardPart: string;
  /** The standard sentence with a gap for each part of the standard form. */
  readonly gappedSentence: string;
}

const GAP = '___';
/** How the parts of a standard form split in its sentence are joined into one option. */
const PART_JOIN = ' … ';

const IncomingCorrection = z.object({
  id: z.string().min(1).optional(),
  nonStandardForm: z.string().min(1),
  examplePair: z.object({ nonStandard: z.string().min(1), standard: z.string().min(1) }),
  distractors: z.tuple([z.string().min(1), z.string().min(1), z.string().min(1)]).optional(),
});

export type ParsedItem =
  | { readonly kind: 'item'; readonly item: BlindItem }
  | { readonly kind: 'skip' }
  | { readonly kind: 'problem'; readonly problem: string };

/** A Correction's sentences as the questions show them, with no options yet. */
export type BlindQuestion = Omit<BlindItem, 'distractors'>;

/**
 * A Correction of the snapshot or a draft as the solver reads it: skipped
 * without own Distractors; a problem, said why, when it does not parse.
 */
export function blindItem(record: unknown, origin: string): ParsedItem {
  const parsed = IncomingCorrection.safeParse(record);
  if (!parsed.success) {
    return { kind: 'problem', problem: `${origin}: ${z.prettifyError(parsed.error)}` };
  }
  const { distractors } = parsed.data;
  if (distractors === undefined) return { kind: 'skip' };
  const question = blindQuestion(record, origin);
  if (question.kind !== 'question') return question;
  const { standardForm } = question.question;
  const [first, second, third] = distractors;
  return {
    kind: 'item',
    item: {
      ...question.question,
      distractors: [
        inCaseOf(first, standardForm),
        inCaseOf(second, standardForm),
        inCaseOf(third, standardForm),
      ],
    },
  };
}

/**
 * The option with its first letter in the case `model`'s has. The base keeps
 * options in lower case, like standard equivalents, and the game gives them
 * the case the right answer has in the sentence (#2624).
 */
export function inCaseOf(option: string, model: string): string {
  const first = model.charAt(0);
  const upper = first !== first.toLocaleLowerCase('uk');
  const head = option.charAt(0);
  return (upper ? head.toLocaleUpperCase('uk') : head.toLocaleLowerCase('uk')) + option.slice(1);
}

/**
 * The sentences of a Correction, own Distractors or none, as the solver's
 * and the writer's questions show them; a problem, said why, when it does not parse.
 */
export function blindQuestion(
  record: unknown,
  origin: string,
):
  | { readonly kind: 'question'; readonly question: BlindQuestion }
  | { readonly kind: 'problem'; readonly problem: string } {
  const parsed = IncomingCorrection.safeParse(record);
  if (!parsed.success) {
    return { kind: 'problem', problem: `${origin}: ${z.prettifyError(parsed.error)}` };
  }
  const { id, nonStandardForm, examplePair } = parsed.data;
  const standard = parseStandardExample(examplePair.standard);
  if (standard.kind === 'broken') {
    return { kind: 'problem', problem: `${origin}: ${standard.problem}` };
  }
  const nonStandard = parseNonStandardExample(examplePair.nonStandard);
  if (nonStandard.kind === 'broken') {
    return { kind: 'problem', problem: `${origin}: ${nonStandard.problem}` };
  }
  const marked = nonStandard.kind === 'marked' ? nonStandard.segments : [];
  const nonStandardParts = marked.flatMap((segment) =>
    segment.kind === 'nonStandardForm' ? [segment.text] : [],
  );
  return {
    kind: 'question',
    question: {
      id: id ?? origin,
      standardForm: standard.segments
        .flatMap((segment) => (segment.kind === 'standardForm' ? [segment.text] : []))
        .join(PART_JOIN),
      sentence:
        nonStandard.kind === 'marked'
          ? nonStandard.segments.map((segment) => segment.text).join('')
          : examplePair.nonStandard,
      nonStandardPart:
        nonStandardParts.length > 0 ? nonStandardParts.join(PART_JOIN) : nonStandardForm,
      gappedSentence: standard.segments
        .map((segment) => (segment.kind === 'standardForm' ? GAP : segment.text))
        .join(''),
    },
  };
}

/** A number in [0, 1), as `Math.random` gives; injected so a run repeats. */
export type Random = () => number;

/** A small seeded generator (mulberry32): the same seed, the same shuffles. */
export function seededRandom(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function shuffled<T>(items: readonly T[], random: Random): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    const here = copy[index];
    const there = copy[other];
    if (here === undefined || there === undefined) continue;
    copy[index] = there;
    copy[other] = here;
  }
  return copy;
}

/** One question to the solver; each test asks its own kind. */
export type SolverQuestion =
  | { readonly test: 'optionsOnly'; readonly options: readonly string[] }
  | {
      readonly test: 'gap';
      readonly gappedSentence: string;
      readonly options: readonly string[];
    }
  | {
      readonly test: 'distractorAlone';
      readonly sentence: string;
      readonly nonStandardPart: string;
      readonly candidate: string;
    }
  | {
      readonly test: 'full';
      readonly sentence: string;
      readonly nonStandardPart: string;
      readonly options: readonly string[];
    };

export type TestName = SolverQuestion['test'];

/** The solver's raw answer and the tokens it was paid for. */
export interface SolverAnswer {
  readonly text: string;
  readonly usage: TokenUsage;
}

/** The model port: the real one is a backend (./backends.ts), the tests' a script. */
export interface Solver {
  ask(question: SolverQuestion): Promise<SolverAnswer>;
}

/** The system prompt every question shares. */
export const SOLVER_SYSTEM =
  'You solve Ukrainian language quiz questions about standard usage (літературна норма). ' +
  'Answer only with the JSON object asked for. Give every reason as one short sentence in Ukrainian.';

const numbered = (options: readonly string[]) =>
  options.map((option, index) => `${String(index + 1)}. ${option}`).join('\n');

/** The text the solver reads for a question: only what its test may show. */
export function promptFor(question: SolverQuestion): string {
  switch (question.test) {
    case 'optionsOnly':
      return [
        'A Ukrainian quiz offers these four options. Exactly one of them is the standard form the quiz wants; the other three are wrong options.',
        'You are not shown the question. Guess which option is the intended answer.',
        numbered(question.options),
        'Answer as {"choice": <1-4>, "confidence": <0-1>, "reason": "<short>"}.',
      ].join('\n\n');
    case 'gap':
      return [
        `Fill the gap (${GAP}) in this Ukrainian sentence with the option that is standard Ukrainian and fits it:`,
        question.gappedSentence,
        numbered(question.options),
        'Answer as {"choice": <1-4>, "confidence": <0-1>, "reason": "<short>"}.',
      ].join('\n\n');
    case 'distractorAlone':
      return [
        `In this Ukrainian sentence the part «${question.nonStandardPart}» is non-standard:`,
        question.sentence,
        `Could «${question.candidate}» be a correct standard replacement for it, keeping the meaning of the sentence?`,
        'Answer as {"fits": <true|false>, "reason": "<short>"}.',
      ].join('\n\n');
    case 'full':
      return [
        `In this Ukrainian sentence the part «${question.nonStandardPart}» is non-standard:`,
        question.sentence,
        'Which option is its correct standard replacement?',
        numbered(question.options),
        'Answer as {"choice": <1-4>, "confidence": <0-1>, "reason": "<short>"}.',
      ].join('\n\n');
  }
}

const CHOICE_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    choice: { type: 'integer', enum: [1, 2, 3, 4] },
    confidence: { type: 'number' },
    reason: { type: 'string' },
  },
  required: ['choice', 'confidence', 'reason'],
  additionalProperties: false,
};

const FITS_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: { fits: { type: 'boolean' }, reason: { type: 'string' } },
  required: ['fits', 'reason'],
  additionalProperties: false,
};

/** The JSON schema the solver's answer to a question must follow (structured outputs). */
export function answerSchemaFor(question: SolverQuestion): Record<string, unknown> {
  return question.test === 'distractorAlone' ? FITS_SCHEMA : CHOICE_SCHEMA;
}

const ChoiceAnswer = z.object({
  choice: z.int().min(1).max(4),
  confidence: z.number().min(0).max(1),
  reason: z.string(),
});

const FitsAnswer = z.object({ fits: z.boolean(), reason: z.string() });

/** An answer that is not the JSON a test asked for: an error, never a pass. */
export class MalformedAnswer extends Error {}

/**
 * The first balanced JSON object in a model's answer: a model without an
 * enforced schema may put text, or a ```json fence, around it. Braces inside
 * the object's strings do not count; undefined when no object parses.
 */
/** The JSON text without a comma right before a closing `}` or `]`, the strings untouched. */
function withoutTrailingCommas(json: string): string {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let index = 0; index < json.length; index++) {
    const char = json[index] ?? '';
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
    } else if (char === '"') inString = true;
    else if (char === ',' && /^\s*[}\]]/u.test(json.slice(index + 1))) continue;
    out += char;
  }
  return out;
}

export function firstJsonObject(text: string): unknown {
  for (let start = text.indexOf('{'); start !== -1; start = text.indexOf('{', start + 1)) {
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let index = start; index < text.length; index++) {
      const char = text[index];
      if (inString) {
        if (escaped) escaped = false;
        else if (char === '\\') escaped = true;
        else if (char === '"') inString = false;
      } else if (char === '"') inString = true;
      else if (char === '{') depth++;
      else if (char === '}' && --depth === 0) {
        const object = text.slice(start, index + 1);
        try {
          return JSON.parse(object);
        } catch {
          // A model sometimes leaves a comma before a closing bracket; read the answer without it.
          try {
            return JSON.parse(withoutTrailingCommas(object));
          } catch {
            break;
          }
        }
      }
    }
  }
  return undefined;
}

function parseAnswer<T>(schema: z.ZodType<T>, text: string): T | undefined {
  const parsed = schema.safeParse(firstJsonObject(text));
  return parsed.success ? parsed.data : undefined;
}

/** How often test a may pick the standard form before it is a hint: 2 of 3 is clearly above chance. */
const OPTIONS_ONLY_SHUFFLES = 3;
const OPTIONS_ONLY_HINT_AT = 2;
const GAP_CONFIDENCE_HINT_AT = 0.8;

export interface Rejected {
  readonly distractor: string;
  readonly reason: string;
}

export interface TestOutcome {
  readonly test: TestName;
  /** A hint says the standard form is easy to guess; it never fails the Correction. */
  readonly outcome: 'pass' | 'hint' | 'fail';
  /** What the solver did, for the report. */
  readonly detail: string;
}

export type BlindResult =
  | {
      readonly item: BlindItem;
      readonly verdict: 'pass' | 'fail';
      readonly failed: readonly TestName[];
      readonly outcomes: readonly TestOutcome[];
      readonly rejected: readonly Rejected[];
    }
  | { readonly item: BlindItem; readonly verdict: 'error'; readonly problem: string };

/** A result the solver gave a verdict on. */
export type CheckedResult = Exclude<BlindResult, { readonly verdict: 'error' }>;

export interface BlindRun {
  readonly results: readonly BlindResult[];
  readonly usage: TokenUsage;
}

/** The questions of one Correction, their options shuffled ahead of every call. */
interface Plan {
  readonly item: BlindItem;
  readonly optionsOnly: readonly (readonly string[])[];
  readonly gap: readonly string[];
  readonly full: readonly string[];
}

function plan(item: BlindItem, random: Random): Plan {
  const options = [item.standardForm, ...item.distractors];
  return {
    item,
    optionsOnly: Array.from({ length: OPTIONS_ONLY_SHUFFLES }, () => shuffled(options, random)),
    gap: shuffled(options, random),
    full: shuffled(options, random),
  };
}

/**
 * Runs the four tests on each Correction, `concurrency` Corrections at a
 * time; the shuffles are drawn first, in order, so a seed repeats a run.
 */
export async function blindCheck(
  items: readonly BlindItem[],
  {
    solver,
    random,
    concurrency = 4,
    onResult,
  }: {
    solver: Solver;
    random: Random;
    concurrency?: number;
    onResult?: (result: BlindResult) => void;
  },
): Promise<BlindRun> {
  const plans = items.map((item) => plan(item, random));
  let usage = NO_USAGE;
  const ask = async (question: SolverQuestion) => {
    const answer = await solver.ask(question);
    usage = addUsage(usage, answer.usage);
    return answer.text;
  };
  const results: BlindResult[] = Array.from({ length: plans.length });
  let next = 0;
  const worker = async () => {
    while (next < plans.length) {
      const index = next++;
      const current = plans[index];
      if (current === undefined) continue;
      const result = await checkOne(current, ask);
      results[index] = result;
      onResult?.(result);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));
  return { results, usage };
}

async function checkOne(
  { item, optionsOnly, gap, full }: Plan,
  ask: (question: SolverQuestion) => Promise<string>,
): Promise<BlindResult> {
  const isStandard = (options: readonly string[], choice: number) =>
    options[choice - 1] === item.standardForm;
  /** A malformed answer gets its question asked once more, then an error with its whole text. */
  const answerTo = async <T>(schema: z.ZodType<T>, question: SolverQuestion): Promise<T> => {
    const first = parseAnswer(schema, await ask(question));
    if (first !== undefined) return first;
    const text = await ask(question);
    const second = parseAnswer(schema, text);
    if (second !== undefined) return second;
    throw new MalformedAnswer(
      `test ${question.test}: the solver's answer is not the JSON asked for: ${text}`,
    );
  };
  try {
    let hits = 0;
    for (const options of optionsOnly) {
      const answer = await answerTo(ChoiceAnswer, { test: 'optionsOnly', options });
      if (isStandard(options, answer.choice)) hits++;
    }
    const a: TestOutcome = {
      test: 'optionsOnly',
      outcome: hits < OPTIONS_ONLY_HINT_AT ? 'pass' : 'hint',
      detail: `picked the standard form ${String(hits)} of ${String(optionsOnly.length)}`,
    };

    const gapAnswer = await answerTo(ChoiceAnswer, {
      test: 'gap',
      gappedSentence: item.gappedSentence,
      options: gap,
    });
    const gapHit = isStandard(gap, gapAnswer.choice);
    const b: TestOutcome = {
      test: 'gap',
      outcome: gapHit && gapAnswer.confidence >= GAP_CONFIDENCE_HINT_AT ? 'hint' : 'pass',
      detail: `picked «${gap[gapAnswer.choice - 1] ?? ''}» with confidence ${String(gapAnswer.confidence)}: ${gapAnswer.reason}`,
    };

    const rejected: Rejected[] = [];
    for (const candidate of item.distractors) {
      const answer = await answerTo(FitsAnswer, {
        test: 'distractorAlone',
        sentence: item.sentence,
        nonStandardPart: item.nonStandardPart,
        candidate,
      });
      if (answer.fits) rejected.push({ distractor: candidate, reason: answer.reason });
    }
    const c: TestOutcome = {
      test: 'distractorAlone',
      outcome: rejected.length === 0 ? 'pass' : 'fail',
      detail: `${String(rejected.length)} of ${String(item.distractors.length)} could be right`,
    };

    const fullAnswer = await answerTo(ChoiceAnswer, {
      test: 'full',
      sentence: item.sentence,
      nonStandardPart: item.nonStandardPart,
      options: full,
    });
    const d: TestOutcome = {
      test: 'full',
      outcome: isStandard(full, fullAnswer.choice) ? 'pass' : 'fail',
      detail: `picked «${full[fullAnswer.choice - 1] ?? ''}»: ${fullAnswer.reason}`,
    };

    const outcomes = [a, b, c, d];
    const failed = outcomes.flatMap(({ test, outcome }) => (outcome === 'fail' ? [test] : []));
    return { item, verdict: failed.length === 0 ? 'pass' : 'fail', failed, outcomes, rejected };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { item, verdict: 'error', problem: message };
  }
}

/** How a report shows an outcome. */
export const OUTCOME_LABELS: Readonly<Record<TestOutcome['outcome'], string>> = {
  pass: 'pass',
  hint: 'hint',
  fail: 'FAIL',
};

export const TEST_LABELS: Readonly<Record<TestName, string>> = {
  optionsOnly: 'a (options only)',
  gap: 'b (gap)',
  distractorAlone: 'c (each Distractor alone)',
  full: 'd (full question)',
};

/** One line with the counts, the tokens and the cost estimate. */
export function summaryLine(run: BlindRun, solverModel: string): string {
  const count = (verdict: BlindResult['verdict']) =>
    run.results.filter((result) => result.verdict === verdict).length;
  const cost = costUsd(run.usage, solverModel);
  return [
    `${String(run.results.length)} checked: ${String(count('pass'))} pass, ${String(count('fail'))} fail, ${String(count('error'))} error;`,
    `tokens ${String(run.usage.input + run.usage.cacheRead + run.usage.cacheWrite)} in, ${String(run.usage.output)} out;`,
    cost === undefined ? `no price for ${solverModel}` : `about $${cost.toFixed(4)}`,
  ].join(' ');
}

/** The Markdown report: per Correction its verdict, failed tests and rejected Distractors. */
export function markdownReport(
  run: BlindRun,
  { solverModel, seed }: { solverModel: string; seed: number },
): string {
  const lines = [
    '# Blind check of Corrections’ own Distractors',
    '',
    `Solver ${solverModel}, seed ${String(seed)}. ${summaryLine(run, solverModel)}`,
    '',
  ];
  for (const result of run.results) {
    const { item } = result;
    lines.push(
      `## ${item.id} · ${result.verdict.toUpperCase()}`,
      '',
      `«${item.nonStandardPart}» → «${item.standardForm}»; Distractors: ${item.distractors.join(', ')}`,
      '',
    );
    if (result.verdict === 'error') {
      lines.push(`- error: ${result.problem}`, '');
      continue;
    }
    if (result.failed.length > 0) {
      lines.push(`- failed: ${result.failed.map((test) => TEST_LABELS[test]).join(', ')}`);
    }
    for (const { test, outcome, detail } of result.outcomes) {
      lines.push(`- ${TEST_LABELS[test]}: ${OUTCOME_LABELS[outcome]}, ${detail}`);
    }
    for (const { distractor, reason } of result.rejected) {
      lines.push(`- rejected ${distractor}: ${reason}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

/** The run as JSON, beside the Markdown report. */
export function jsonReport(
  run: BlindRun,
  { solverModel, seed }: { solverModel: string; seed: number },
): string {
  return `${JSON.stringify(
    { solverModel, seed, costUsd: costUsd(run.usage, solverModel), ...run },
    null,
    2,
  )}\n`;
}
