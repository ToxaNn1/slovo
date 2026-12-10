/**
 * The model step of the Word conveyor (spec #2658): the only stage that asks
 * a language model, on ready Word drafts only.
 *
 * - Pass 1, the rewrite: on each sourced draft not yet in the Edition's own
 *   words (or each a sourced `gate.json` passed), the model assigns the
 *   Category from the Edition's list, never one that needs a Word History,
 *   and rewrites the Definitions, the etymology and one own Example (ADR
 *   0146). Examples by public-domain authors stay as quoted; `sources` becomes
 *   «Власна лексикографічна редакція».
 * - Pass 2+, the fix: on each draft a rewritten `gate.json` marks `fix`, the
 *   model gets the gate's flags, with the options the games showed, and may
 *   change only the fields those flags name.
 *
 * Every answer is parsed with its schema where it enters and refused if it
 * breaks it, or if the draft it makes is no Word; a refused or failed answer
 * leaves the draft file as it was. The tokens of every call are reported.
 */
import { writeFileSync } from 'node:fs';
import { basename } from 'node:path';

import {
  AspectSchema,
  GenderSchema,
  PartOfSpeechSchema,
  WordSchema,
  type EditionConfig,
} from '@slovo/contracts';
import { z } from 'zod';

import type { Model } from './backends';
import { firstJsonObject, type TokenUsage } from './blind-check';
import type { GateReport } from './gate';
import { readDraftFiles, type Draft } from './input';

/** The `sources` of every Entry in the Edition's own words (ADR 0146). */
export const OWN_SOURCE = 'Власна лексикографічна редакція';

/** The answer that drops a draft no Category fits. */
const NO_CATEGORY = 'none';

/**
 * The owner's rules for a Word's own text (ADR 0146 and the lessons of the
 * content waves), in one place: Edition content, so Ukrainian.
 */
export const REWRITER_SYSTEM = `Ти редактор української колекції рідкісних слів. Тобі дають чернетку Слова, зібрану зі словників, і ти пишеш її текст власними словами колекції: нічого не копіюєш зі словника, лише передаєш зміст простою сучасною українською.
Правила:
1. Основне тлумачення (primaryDefinition) — одне повне речення-фраза на 35–80 знаків, яке пояснює значення так, щоб читач без словника зрозумів. Без самої леми та її спільнокореневих слів, без словникових скорочень («перев.», «заст.», «розм.»), без дужок, без «Те саме, що…», «Див.…», «Зменш. до…».
2. Додаткові тлумачення (extraDefinitions) лише для справді інших значень з чернетки, кожне за тими самими правилами; для слова з одним значенням — порожній список.
3. Власний приклад (ownExample) — одне природне сучасне речення без автора, з лемою в якійсь її формі, контекст якого показує значення. Не грубе, не похмуре.
4. Приклади з чернетки, що мають автора, лишаються дослівно лише тоді, коли автор помер 70 і більше років тому (суспільне надбання) і речення доречне: назви їхні номери (з 0) у keptExamples. Приклади без автора не лишай.
5. Етимологію (etymology) пиши одним-двома реченнями, які зрозуміє читач без мовознавства: без дужок, посилань, скорочень мов («псл.», «дінд.»). Коли певних даних немає, поверни null — нічого не вигадуй.
6. Категорію (categoryId) обирай лише зі списку, за справжнім значенням слова; якщо жодна не пасує, поверни "none". Коли категорію вже задано, поверни саме її.
7. Не змінюй значення слова і не додавай фактів, яких немає в чернетці.
8. Апостроф пиши лише як ʼ (U+02BC).
Коли тобі дають прапорці перевірки (виправлення), змінюй лише поля, які вони називають, і лише так, щоб прапорець зник; варіанти ігор у прапорці показують, що бачить гравець: тлумачення не має виділятися довжиною чи видавати слово.`;

/** The Categories a model may assign: the Edition's, but none that needs a Word History. */
function assignable(config: EditionConfig): EditionConfig['categories'] {
  return config.categories.filter(({ id }) => !config.categoriesRequiringHistory.includes(id));
}

/** The fields a fix may change, as the model names them: `ownExample` stands for the Example without an author. */
const FixChanges = z.strictObject({
  categoryId: z.string().min(1),
  partOfSpeech: PartOfSpeechSchema,
  gender: GenderSchema,
  aspect: AspectSchema,
  primaryDefinition: z.string().trim().min(1),
  extraDefinitions: z.array(z.string().trim().min(1)),
  ownExample: z.string().trim().min(1),
  etymology: z.string().trim().min(1),
  synonyms: z.array(z.string().trim().min(1)),
});

type FixField = keyof z.infer<typeof FixChanges>;

const FIX_FIELDS = new Set<string>(FixChanges.keyof().options);

function isFixField(field: string): field is FixField {
  return FIX_FIELDS.has(field);
}

const TEXT_FIELDS: readonly FixField[] = ['primaryDefinition', 'extraDefinitions', 'ownExample'];
const FORM_FIELDS: readonly FixField[] = ['partOfSpeech', 'gender', 'aspect'];

/**
 * The fields a flag of the gate lets the fix change: the field a content
 * rule names, the form field `forms` doubts, the Definition or the form
 * fields the games point at; the text fields for a flag that names none.
 */
export function flaggedFields(flag: string): readonly FixField[] {
  if (flag.startsWith('check: ')) {
    const path = /^check: REFUSED [^\s(:]+ \(([^)]+)\):/u.exec(flag)?.[1];
    const top = path?.split(/[.[]/u)[0];
    const field = top === 'examples' ? 'ownExample' : top;
    return field !== undefined && isFixField(field) ? [field] : TEXT_FIELDS;
  }
  if (flag.startsWith('forms: ')) {
    if (flag.startsWith('forms: aspect')) return ['aspect'];
    if (flag.startsWith('forms: gender')) return ['gender'];
    return ['aspect', 'gender'];
  }
  if (flag.startsWith('games: the primary Definition is')) return ['primaryDefinition'];
  if (flag.startsWith('games: «Значення слова» cannot ask it')) return ['primaryDefinition'];
  if (
    flag.startsWith('games: «Вгадай слово» has no options') ||
    flag.startsWith('games: no option of «Вгадай слово»')
  ) {
    return FORM_FIELDS;
  }
  if (flag.startsWith('games: not a Word')) return [...TEXT_FIELDS, ...FORM_FIELDS];
  return TEXT_FIELDS;
}

/** One draft's outcome of the model step, with the tokens its call took (none when the call failed). */
export type RewriteOutcome = {
  /** The draft's file name in the drafts folder. */
  readonly file: string;
  readonly lemma: string;
  readonly usage: TokenUsage;
} & (
  | { readonly outcome: 'rewritten' | 'fixed' }
  | { readonly outcome: 'dropped' | 'refused'; readonly reason: string }
);

export interface RewriteResult {
  readonly outcomes: readonly RewriteOutcome[];
  /** The tokens of every call, summed. */
  readonly usage: TokenUsage;
}

export interface RewriteRequest {
  /** The drafts folder; each draft changed is written back in place. */
  readonly folder: string;
  readonly config: EditionConfig;
  readonly model: Model;
  /**
   * The gate's verdicts: a sourced report names the drafts to rewrite (those
   * it passed), a rewritten one the drafts to fix and their flags. Without
   * one, every draft not yet in the Edition's own words is rewritten.
   */
  readonly gate?: GateReport | undefined;
}

const NO_USAGE: TokenUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

/** The model step on a drafts folder: pass 1 or a fix pass, as the gate's report says. */
export async function rewriteWords(
  request: RewriteRequest,
): Promise<({ ok: true } & RewriteResult) | { ok: false; problems: readonly string[] }> {
  const read = readDraftFiles(request.folder);
  if (!read.ok) return { ok: false, problems: read.problems };
  const { gate } = request;
  const outcomes: RewriteOutcome[] = [];
  if (gate?.mode === 'rewritten') {
    const flagsOf = new Map(
      gate.drafts.flatMap((entry) => (entry.verdict === 'fix' ? [[entry.file, entry.flags]] : [])),
    );
    for (const draft of read.drafts) {
      const flags = flagsOf.get(basename(draft.file));
      if (flags !== undefined) outcomes.push(await fix(draft, flags, request));
    }
  } else {
    const passed =
      gate === undefined
        ? undefined
        : new Set(gate.drafts.flatMap(({ file, verdict }) => (verdict === 'pass' ? [file] : [])));
    for (const draft of read.drafts) {
      if (passed !== undefined && !passed.has(basename(draft.file))) continue;
      if (isOwn(draft.draft)) continue;
      outcomes.push(await rewrite(draft, request));
    }
  }
  return {
    ok: true,
    outcomes,
    usage: outcomes.reduce((sum, { usage }) => addUsage(sum, usage), NO_USAGE),
  };
}

/** The lines a run prints: one per draft with its tokens, then the counts and the tokens in all. */
export function rewriteSummary({ outcomes, usage }: RewriteResult): string[] {
  const tokens = (used: TokenUsage) =>
    `${String(used.input + used.cacheRead + used.cacheWrite)} in, ${String(used.output)} out`;
  const count = (outcome: RewriteOutcome['outcome']) =>
    outcomes.filter((one) => one.outcome === outcome).length;
  return [
    ...outcomes.map((one) =>
      [
        one.outcome,
        one.file,
        one.lemma,
        `tokens ${tokens(one.usage)}`,
        ...('reason' in one ? [one.reason] : []),
      ].join('\t'),
    ),
    `${String(outcomes.length)} drafts: ${String(count('rewritten'))} rewritten, ${String(count('fixed'))} fixed, ${String(count('dropped'))} dropped, ${String(count('refused'))} refused; tokens ${tokens(usage)}`,
  ];
}

function addUsage(a: TokenUsage, b: TokenUsage): TokenUsage {
  return {
    input: a.input + b.input,
    output: a.output + b.output,
    cacheRead: a.cacheRead + b.cacheRead,
    cacheWrite: a.cacheWrite + b.cacheWrite,
  };
}

/** A draft whose every source is the Edition's own is rewritten already. */
function isOwn(draft: Record<string, unknown>): boolean {
  const { sources } = draft;
  return (
    Array.isArray(sources) &&
    sources.length > 0 &&
    sources.every(
      (source: unknown) => z.object({ title: z.literal(OWN_SOURCE) }).safeParse(source).success,
    )
  );
}

/** The draft's fields the prompts and the rewrite read, as `source:words` writes them. */
const SourcedDraft = z.looseObject({
  lemma: z.string().min(1),
  categoryId: z.string().min(1).optional(),
  examples: z.array(z.object({ text: z.string(), author: z.string().optional() })).default([]),
});

type Called =
  | { readonly ok: true; readonly answer: unknown; readonly usage: TokenUsage }
  | { readonly ok: false; readonly reason: string };

/** One call of the model; a failed one is a reason, never a throw. */
async function ask(model: Model, prompt: string, schema: Record<string, unknown>): Promise<Called> {
  try {
    const { text, usage } = await model.complete({ system: REWRITER_SYSTEM, prompt, schema });
    return { ok: true, answer: firstJsonObject(text), usage };
  } catch (error) {
    return {
      ok: false,
      reason: `the model call failed: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

/** The Edition's Categories a model may assign, one per line with its description. */
function categoryLines(config: EditionConfig): string[] {
  return assignable(config).map(
    ({ id, displayName, description }) => `- ${id} — ${displayName}: ${description}`,
  );
}

function rewritePrompt(
  draft: Record<string, unknown>,
  given: string | undefined,
  config: EditionConfig,
) {
  return [
    'Чернетка Слова (JSON зі словника):',
    JSON.stringify(draft, null, 2),
    '',
    given === undefined
      ? 'Категорії колекції (обери одну або "none"):'
      : `Категорію вже задано: ${given}. Категорії колекції для довідки:`,
    ...categoryLines(config),
  ].join('\n');
}

function rewriteSchema(config: EditionConfig): Record<string, unknown> {
  const text = { type: 'string' };
  return {
    type: 'object',
    properties: {
      categoryId: {
        type: 'string',
        enum: [...assignable(config).map(({ id }) => id), NO_CATEGORY],
      },
      primaryDefinition: text,
      extraDefinitions: { type: 'array', items: text },
      keptExamples: { type: 'array', items: { type: 'integer' } },
      ownExample: text,
      etymology: { anyOf: [text, { type: 'null' }] },
    },
    required: [
      'categoryId',
      'primaryDefinition',
      'extraDefinitions',
      'keptExamples',
      'ownExample',
      'etymology',
    ],
    additionalProperties: false,
  };
}

const RewriteAnswer = z.object({
  categoryId: z.string().min(1),
  primaryDefinition: z.string().trim().min(1),
  extraDefinitions: z.array(z.string().trim().min(1)),
  keptExamples: z.array(z.int().nonnegative()),
  ownExample: z.string().trim().min(1),
  etymology: z.string().trim().min(1).nullable(),
});

/** Pass 1 on one draft. */
async function rewrite(draft: Draft, { config, model }: RewriteRequest): Promise<RewriteOutcome> {
  const names = { file: basename(draft.file), lemma: lemmaOf(draft.draft) };
  const sourced = SourcedDraft.safeParse(draft.draft);
  if (!sourced.success) {
    return {
      ...names,
      usage: NO_USAGE,
      outcome: 'refused',
      reason: `not a Word draft: ${issues(sourced.error)}`,
    };
  }
  const given = sourced.data.categoryId;
  const called = await ask(model, rewritePrompt(draft.draft, given, config), rewriteSchema(config));
  if (!called.ok) return { ...names, usage: NO_USAGE, outcome: 'refused', reason: called.reason };
  const { usage } = called;
  const parsed = RewriteAnswer.safeParse(called.answer);
  if (!parsed.success) {
    return {
      ...names,
      usage,
      outcome: 'refused',
      reason: `the answer breaks its schema: ${issues(parsed.error)}`,
    };
  }
  const answer = parsed.data;
  if (given === undefined && answer.categoryId === NO_CATEGORY) {
    return { ...names, usage, outcome: 'dropped', reason: 'no Category of the Edition fits it' };
  }
  const categoryId = given ?? answer.categoryId;
  const refusal = categoryRefusal(categoryId, config);
  if (refusal !== undefined) return { ...names, usage, outcome: 'refused', reason: refusal };
  const { examples } = sourced.data;
  const kept = answer.keptExamples.map((index) => examples[index]);
  const quoted = kept.flatMap((example) => (example?.author === undefined ? [] : [example]));
  if (quoted.length !== kept.length) {
    return {
      ...names,
      usage,
      outcome: 'refused',
      reason: 'keptExamples names an Example with no author to quote',
    };
  }
  const { extraDefinitions: _extra, etymology: _etymology, ...rest } = draft.draft;
  const next: Record<string, unknown> = {
    ...rest,
    primaryDefinition: nfc(answer.primaryDefinition),
    ...(answer.extraDefinitions.length === 0
      ? {}
      : { extraDefinitions: answer.extraDefinitions.map(nfc) }),
    examples: [...quoted, { text: nfc(answer.ownExample) }],
    ...(answer.etymology === null ? {} : { etymology: nfc(answer.etymology) }),
    categoryId,
    sources: [{ title: OWN_SOURCE }],
  };
  return written(draft, next, { ...names, usage }, 'rewritten');
}

function fixPrompt(
  draft: Record<string, unknown>,
  flags: readonly string[],
  fields: readonly FixField[],
  config: EditionConfig,
) {
  return [
    'Слово (JSON):',
    JSON.stringify(draft, null, 2),
    '',
    'Прапорці перевірки, які треба зняти:',
    ...flags.map((flag) => `- ${flag}`),
    '',
    `Змінювати можна лише ці поля: ${fields.join(', ')} (ownExample — власний приклад без автора). Поверни {"changes": {…}} лише з тими полями, які змінюєш.`,
    ...(fields.includes('categoryId') ? ['', 'Категорії колекції:', ...categoryLines(config)] : []),
  ].join('\n');
}

const FIX_SCHEMA_OF: Readonly<Record<FixField, Record<string, unknown>>> = {
  categoryId: { type: 'string' },
  partOfSpeech: { type: 'string', enum: [...PartOfSpeechSchema.options] },
  gender: { type: 'string', enum: [...GenderSchema.options] },
  aspect: { type: 'string', enum: [...AspectSchema.options] },
  primaryDefinition: { type: 'string' },
  extraDefinitions: { type: 'array', items: { type: 'string' } },
  ownExample: { type: 'string' },
  etymology: { type: 'string' },
  synonyms: { type: 'array', items: { type: 'string' } },
};

function fixSchema(fields: readonly FixField[]): Record<string, unknown> {
  return {
    type: 'object',
    properties: {
      changes: {
        type: 'object',
        properties: Object.fromEntries(fields.map((field) => [field, FIX_SCHEMA_OF[field]])),
        additionalProperties: false,
      },
    },
    required: ['changes'],
    additionalProperties: false,
  };
}

const FixAnswer = z.object({ changes: FixChanges.partial() });

/** A fix pass on one draft: only the fields its flags name may change. */
async function fix(
  draft: Draft,
  flags: readonly string[],
  { config, model }: RewriteRequest,
): Promise<RewriteOutcome> {
  const names = { file: basename(draft.file), lemma: lemmaOf(draft.draft) };
  const fields = [...new Set(flags.flatMap(flaggedFields))];
  const called = await ask(model, fixPrompt(draft.draft, flags, fields, config), fixSchema(fields));
  if (!called.ok) return { ...names, usage: NO_USAGE, outcome: 'refused', reason: called.reason };
  const { usage } = called;
  const parsed = FixAnswer.safeParse(called.answer);
  if (!parsed.success) {
    return {
      ...names,
      usage,
      outcome: 'refused',
      reason: `the answer breaks its schema: ${issues(parsed.error)}`,
    };
  }
  const { ownExample, ...changes } = parsed.data.changes;
  const unflagged = Object.keys(parsed.data.changes).filter(
    (field) => !fields.some((allowed) => allowed === field),
  );
  if (unflagged.length > 0) {
    return {
      ...names,
      usage,
      outcome: 'refused',
      reason: `the answer changes ${unflagged.join(', ')}, which no flag names`,
    };
  }
  if (Object.keys(parsed.data.changes).length === 0) {
    return { ...names, usage, outcome: 'refused', reason: 'the answer changes nothing' };
  }
  if (changes.categoryId !== undefined) {
    const refusal = categoryRefusal(changes.categoryId, config);
    if (refusal !== undefined) return { ...names, usage, outcome: 'refused', reason: refusal };
  }
  const next: Record<string, unknown> = { ...draft.draft, ...normalized(changes) };
  if (ownExample !== undefined) {
    const examples = SourcedDraft.shape.examples.safeParse(draft.draft['examples']);
    const quoted = (examples.success ? examples.data : []).filter(
      ({ author }) => author !== undefined,
    );
    next['examples'] = [...quoted, { text: nfc(ownExample) }];
  }
  return written(draft, next, { ...names, usage }, 'fixed');
}

/** The changed text fields in NFC. */
function normalized(changes: Readonly<Record<string, unknown>>) {
  return Object.fromEntries(
    Object.entries(changes).map(([field, value]) => [
      field,
      typeof value === 'string' ? nfc(value) : Array.isArray(value) ? value.map(nfc) : value,
    ]),
  );
}

/** Why a Category may not be set: not the Edition's, or one that needs a Word History. */
function categoryRefusal(categoryId: string, config: EditionConfig): string | undefined {
  if (config.categoriesRequiringHistory.includes(categoryId)) {
    return `the Category ${categoryId} needs a Word History, which the model step does not write`;
  }
  if (!config.categories.some(({ id }) => id === categoryId)) {
    return `the Category ${categoryId} is not one of the Edition's`;
  }
  return undefined;
}

/** Writes the draft back when the Word schema takes it; else the draft stays as it was. */
function written(
  draft: Draft,
  next: Record<string, unknown>,
  common: { file: string; lemma: string; usage: TokenUsage },
  outcome: 'rewritten' | 'fixed',
): RewriteOutcome {
  const word = WordSchema.safeParse(next);
  if (!word.success) {
    return {
      ...common,
      outcome: 'refused',
      reason: `the result is no Word: ${issues(word.error)}`,
    };
  }
  writeFileSync(draft.file, `${JSON.stringify(next, null, 2)}\n`);
  return { ...common, outcome };
}

function lemmaOf(draft: Record<string, unknown>): string {
  return typeof draft['lemma'] === 'string' ? draft['lemma'] : '';
}

function nfc(text: string): string {
  return text.trim().normalize('NFC');
}

function issues(error: z.ZodError): string {
  return error.issues.map(({ path, message }) => `${path.join('.')} ${message}`).join('; ');
}
