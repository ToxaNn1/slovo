/**
 * `pnpm content games`: what the games would offer beside each Word draft,
 * by the Core's own Distractor order and Word Meaning Round, against the live
 * Words: a wrong form or Definition shows as a give-away or a silly option
 * before `add`.
 */
import { WordSchema, type Word } from '@slovo/contracts';
import { wordGameOptions, type Random } from '@slovo/core';

import type { Draft } from './input';

/** One seed for every draft, so a rerun prints the same options. */
const SEED = 7;

/** A small seeded random (mulberry32): the same draws on every run. */
function seededRandom(seed: number): Random {
  let state = seed;
  return {
    next() {
      state = (state + 0x6d_2b_79_f5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
    },
  };
}

/** The report lines: each draft's Lemma, form and id, then the Lemmas and the Definitions offered beside it. */
export function gameReport({
  drafts,
  live,
  edition,
}: {
  readonly drafts: readonly Draft[];
  readonly live: readonly unknown[];
  readonly edition: Parameters<typeof wordGameOptions>[0]['edition'];
}): string[] {
  const problems: string[] = [];
  const words: Word[] = [];
  for (const { draft, file } of drafts) {
    const parsed = WordSchema.safeParse(draft);
    if (parsed.success) words.push(parsed.data);
    else
      problems.push(
        `${file}: not a Word: ${parsed.error.issues.map(({ path, message }) => `${path.join('.')} ${message}`).join('; ')}`,
      );
  }
  const liveWords = live.flatMap((record) => {
    const parsed = WordSchema.safeParse(record);
    return parsed.success && !parsed.data.retired ? [parsed.data] : [];
  });
  const eligible = [...liveWords, ...words];
  const lines = [...problems];
  for (const word of words.toSorted((a, b) => a.lemma.localeCompare(b.lemma, 'uk'))) {
    const options = wordGameOptions({ word, eligible, edition, random: seededRandom(SEED) });
    const form = word.gender ?? word.aspect ?? '-';
    lines.push(
      `${word.lemma} [${word.partOfSpeech}/${form}] ${word.id}`,
      `  слово: ${options.guessWord.join(' · ') || 'НЕМАЄ'}`,
      `  значення: ${options.wordMeaning?.join(' | ') ?? 'НЕ ПИТАЄТЬСЯ'}`,
    );
  }
  return lines;
}
