/**
 * The Word conveyor's two model checks (#2672), the ones a deterministic
 * gate cannot make, each one call per pick round or chunk:
 *
 * - `obviousLemmas`, on a pick before any request: which Lemmas an ordinary
 *   adult speaker knows and uses, too obvious for a rare-word collection;
 * - `senseFlags`, after each gate round: which Examples of a rewritten draft
 *   show a sense none of its Definitions gives, as `sense:` flags the fix
 *   round rewrites.
 *
 * Answers are JSON, parsed once here where they enter. A failed call or an
 * answer that is not the JSON asked for is a reason, never a throw.
 */
import { basename } from 'node:path';

import { z } from 'zod';

import type { Model } from './backends';
import { firstJsonObject } from './blind-check';
import type { Draft } from './input';

export const OBVIOUS_SYSTEM =
  'Ти редактор української колекції рідкісних і забутих слів. Колекція не бере слів, які звичайний дорослий мовець знає і вживає сам: повсякденних, шкільних, загальновідомих термінів. ' +
  'Рідкісне, застаріле, діалектне, книжне чи вузькофахове слово колекції пасує, навіть коли його корінь знайомий. Відповідай лише JSON, кожну причину одним коротким реченням.';

export const SENSE_SYSTEM =
  'Ти суворий редактор українського словника. Перевіряєш, чи кожен приклад уживає слово саме в тому значенні, яке дає одне з його тлумачень. ' +
  'Перевіряй кожне тлумачення: основне і додаткові. Читай їх буквально, з усіма обмеженнями: коли тлумачення каже «у Стародавньому Римі», приклад про сучасну країну йому не пасує. ' +
  'Не пасує й приклад, де слово вжито як іншу частину мови (прикметник як іменник), переносно, коли тлумачення пряме, або як омонім. Сумніваєшся — став fits: false. ' +
  'Відповідай лише JSON, кожну причину одним коротким реченням.';

/** Each check's outcome: per draft file what it found, or why the call gave nothing. */
export type CheckResult<T> =
  | { readonly ok: true; readonly found: ReadonlyMap<string, T> }
  | { readonly ok: false; readonly reason: string };

const ObviousAnswer = z.object({
  words: z.array(z.object({ n: z.int().positive(), obvious: z.boolean(), reason: z.string() })),
});

const OBVIOUS_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    words: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          n: { type: 'integer' },
          obvious: { type: 'boolean' },
          reason: { type: 'string' },
        },
        required: ['n', 'obvious', 'reason'],
        additionalProperties: false,
      },
    },
  },
  required: ['words'],
  additionalProperties: false,
};

const SenseAnswer = z.object({
  examples: z.array(
    z.object({
      n: z.int().positive(),
      example: z.int().positive(),
      fits: z.boolean(),
      reason: z.string(),
    }),
  ),
});

const SENSE_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    examples: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          n: { type: 'integer' },
          example: { type: 'integer' },
          fits: { type: 'boolean' },
          reason: { type: 'string' },
        },
        required: ['n', 'example', 'fits', 'reason'],
        additionalProperties: false,
      },
    },
  },
  required: ['examples'],
  additionalProperties: false,
};

const DraftText = z.looseObject({
  lemma: z.string(),
  primaryDefinition: z.string().optional(),
  extraDefinitions: z.array(z.string()).default([]),
  examples: z.array(z.object({ text: z.string() })).default([]),
});

type DraftText = z.infer<typeof DraftText>;

function textOf(draft: Draft): DraftText {
  const parsed = DraftText.safeParse(draft.draft);
  return parsed.success ? parsed.data : { lemma: '', extraDefinitions: [], examples: [] };
}

async function ask<T>(
  model: Model,
  call: { system: string; prompt: string; schema: Record<string, unknown>; effort?: 'low' },
  answer: z.ZodType<T>,
): Promise<{ ok: true; value: T } | { ok: false; reason: string }> {
  try {
    const { text } = await model.complete(call);
    const parsed = answer.safeParse(firstJsonObject(text));
    if (!parsed.success)
      return { ok: false, reason: `the answer breaks its schema: ${parsed.error.message}` };
    return { ok: true, value: parsed.data };
  } catch (error) {
    return {
      ok: false,
      reason: `the model call failed: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

/** A picked Lemma the obvious check sees: the Lemma and what tells its sense apart, e.g. its part of speech and СУМ-11 article. */
export interface Candidate {
  readonly lemma: string;
  readonly hint: string;
}

/** The obvious Lemmas of a pick, before any request: Lemma → the model's reason. */
export async function obviousLemmas(
  model: Model,
  candidates: readonly Candidate[],
): Promise<CheckResult<string>> {
  if (candidates.length === 0) return { ok: true, found: new Map() };
  const lines = candidates.map(
    ({ lemma, hint }, index) => `${String(index + 1)}. ${lemma} — ${hint}`,
  );
  const asked = await ask(
    model,
    {
      system: OBVIOUS_SYSTEM,
      effort: 'low',
      prompt: [
        'Для кожного слова скажи, чи воно надто очевидне для колекції рідкісних слів (obvious: true), чи пасує їй (obvious: false).',
        lines.join('\n'),
        'Відповідь: {"words": [{"n": <номер>, "obvious": <true|false>, "reason": "<коротко>"}]}, по одному на кожне слово.',
      ].join('\n\n'),
      schema: OBVIOUS_SCHEMA,
    },
    ObviousAnswer,
  );
  if (!asked.ok) return asked;
  const found = new Map<string, string>();
  for (const { n, obvious, reason } of asked.value.words) {
    const candidate = candidates[n - 1];
    if (obvious && candidate !== undefined) found.set(candidate.lemma, reason);
  }
  return { ok: true, found };
}

/** The `sense:` flags of a chunk's rewritten drafts: draft file → its flags, only for drafts with one. */
export async function senseFlags(
  model: Model,
  drafts: readonly Draft[],
): Promise<CheckResult<readonly string[]>> {
  if (drafts.length === 0) return { ok: true, found: new Map() };
  const blocks = drafts.map((draft, index) => {
    const { lemma, primaryDefinition, extraDefinitions, examples } = textOf(draft);
    return [
      `${String(index + 1)}. ${lemma}`,
      `Тлумачення: ${[primaryDefinition ?? '', ...extraDefinitions].join(' | ')}`,
      ...examples.map((example, at) => `Приклад ${String(at + 1)}: ${example.text}`),
    ].join('\n');
  });
  const asked = await ask(
    model,
    {
      system: SENSE_SYSTEM,
      prompt: [
        'Для кожного прикладу кожного слова скажи, чи слово вжито в ньому в одному з його тлумачень (fits: true), чи в іншому значенні (fits: false).',
        blocks.join('\n\n'),
        'Відповідь: {"examples": [{"n": <номер слова>, "example": <номер прикладу>, "fits": <true|false>, "reason": "<коротко>"}]}, по одному на кожен приклад.',
      ].join('\n\n'),
      schema: SENSE_SCHEMA,
    },
    SenseAnswer,
  );
  if (!asked.ok) return asked;
  const found = new Map<string, string[]>();
  for (const { n, example, fits, reason } of asked.value.examples) {
    const draft = drafts[n - 1];
    if (fits || draft === undefined) continue;
    const text = textOf(draft).examples[example - 1]?.text;
    if (text === undefined) continue;
    const file = basename(draft.file);
    found.set(file, [
      ...(found.get(file) ?? []),
      `sense: Example ${String(example)} shows a sense none of the Definitions gives: «${text}» (${reason})`,
    ]);
  }
  return { ok: true, found };
}
