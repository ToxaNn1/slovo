import { z } from 'zod';

import type { ScenarioAsk } from '../studio-ports';
import type { Candidate } from './post-words';

/** What the writer of a «Пост» pick is: the same on every call, so it is read from the prompt cache. */
export const POST_PICK_PROMPT = `You pick Words for SLOVO's Instagram carousel «Пост»: a red cover with a short title, then one slide per Word of our Ukrainian rare-word app.

Rules:
- Pick only from the candidates you are given, by their ids. Never invent a Word or an id.
- Every Word fits the owner's theme; read each candidate's meaning, not only its category.
- Pick non-obvious Words: ones an ordinary Ukrainian speaker would not use every day, but that are a pleasure to learn. Skip the obvious ones.
- Mix the Rarity (1 known … 5 rarest): not all of one level.
- Order them to keep a reader swiping: a strong Word first.
- The cover title is Ukrainian, at most 60 characters, a hook in SLOVO's voice: direct, warm, a little playful, no emoji, no hashtags.

Answer with JSON only: {"cover": "…", "wordIds": ["…", …]}.`;

/** The ask of a pick: the theme, the count and the candidates, one line each. */
export function pickAsk(
  theme: string,
  count: number,
  candidates: readonly Candidate[],
): ScenarioAsk {
  const lines = candidates.map(
    (word) =>
      `${word.wordId} ${word.lemma} · rarity ${String(word.rarity)} · ${word.categoryId} · ${word.meaning}`,
  );
  return {
    system: POST_PICK_PROMPT,
    prompt:
      `## The theme\n\n${theme}\n\n` +
      `## The candidates (id lemma · rarity · category · meaning)\n\n${lines.join('\n')}\n\n` +
      `## The task\n\nPick ${String(count)} Words for the theme and write the cover title.`,
    images: [],
  };
}

const PickAnswerSchema = z.object({
  cover: z.string().trim().min(1).max(120),
  wordIds: z.array(z.string()),
});

/**
 * The cover and the picked ids of a reply, or why it cannot be taken: not
 * JSON of the shape, a Word that is not a candidate, a repeat or a wrong count.
 */
export function readPick(
  reply: string,
  count: number,
  candidates: ReadonlySet<string>,
): { readonly cover: string; readonly wordIds: string[] } | { readonly problem: string } {
  const json = /\{[\s\S]*\}/.exec(reply)?.[0];
  let parsed: unknown;
  try {
    parsed = json === undefined ? undefined : JSON.parse(json);
  } catch {
    parsed = undefined;
  }
  const answer = PickAnswerSchema.safeParse(parsed);
  if (!answer.success) return { problem: 'The answer is not JSON of {"cover", "wordIds"}.' };
  const { cover, wordIds } = answer.data;
  const unknown = wordIds.filter((id) => !candidates.has(id));
  if (unknown.length > 0)
    return { problem: `These ids are not candidates: ${unknown.join(', ')}.` };
  if (new Set(wordIds).size !== wordIds.length) return { problem: 'A Word is picked twice.' };
  if (wordIds.length !== count)
    return {
      problem: `${String(wordIds.length)} Words were picked, not ${String(count)}.`,
    };
  return { cover, wordIds };
}

/** The ask that follows a reply that cannot be taken: the same ask, told what went wrong. */
export function repairPick(ask: ScenarioAsk, reply: string, problem: string): ScenarioAsk {
  return {
    ...ask,
    prompt:
      `${ask.prompt}\n\n## Your last answer could not be taken\n\n${reply.slice(0, 2000)}\n\n` +
      `${problem} Answer again with JSON only, picking only from the candidates' ids.`,
  };
}
