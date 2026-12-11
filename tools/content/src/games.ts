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

/** What the games would offer beside each Word draft, or why a draft is no Word. */
export interface DraftGames {
  /** The drafts that are no Word, each with its file and why. */
  readonly problems: readonly { readonly file: string; readonly problem: string }[];
  /** The Word drafts by Lemma, each with its file and the options the games give it. */
  readonly words: readonly {
    readonly file: string;
    readonly word: Word;
    readonly options: WordGameOptions;
  }[];
}

/** The options of the games each Word is shown beside, the drafts among the live Words. */
export type WordGameOptions = ReturnType<typeof wordGameOptions>;

/** The options the games give each Word draft, by the Core's own Distractor order, among the live Words and the other drafts. */
export function draftGames({
  drafts,
  live,
  edition,
}: {
  readonly drafts: readonly Draft[];
  readonly live: readonly unknown[];
  readonly edition: Parameters<typeof wordGameOptions>[0]['edition'];
}): DraftGames {
  const problems: { file: string; problem: string }[] = [];
  const words: { file: string; word: Word }[] = [];
  for (const { draft, file } of drafts) {
    const parsed = WordSchema.safeParse(draft);
    if (parsed.success) words.push({ file, word: parsed.data });
    else
      problems.push({
        file,
        problem: `not a Word: ${parsed.error.issues.map(({ path, message }) => `${path.join('.')} ${message}`).join('; ')}`,
      });
  }
  const liveWords = live.flatMap((record) => {
    const parsed = WordSchema.safeParse(record);
    return parsed.success && !parsed.data.retired ? [parsed.data] : [];
  });
  const eligible = [...liveWords, ...words.map(({ word }) => word)];
  return {
    problems,
    words: words
      .toSorted((a, b) => a.word.lemma.localeCompare(b.word.lemma, 'uk'))
      .map(({ file, word }) => ({
        file,
        word,
        options: wordGameOptions({ word, eligible, edition, random: seededRandom(SEED) }),
      })),
  };
}

/** The two lines of options a draft is shown beside: «Вгадай слово»'s Lemmas, «Значення слова»'s Definitions. */
export function optionLines({ guessWord, wordMeaning }: WordGameOptions): [string, string] {
  return [
    `  слово: ${guessWord.join(' · ') || 'НЕМАЄ'}`,
    `  значення: ${wordMeaning?.join(' | ') ?? 'НЕ ПИТАЄТЬСЯ'}`,
  ];
}

/** The report lines: each draft's Lemma, form and id, then the Lemmas and the Definitions offered beside it. */
export function gameReport(request: Parameters<typeof draftGames>[0]): string[] {
  const { problems, words } = draftGames(request);
  return [
    ...problems.map(({ file, problem }) => `${file}: ${problem}`),
    ...words.flatMap(({ word, options }) => [
      `${word.lemma} [${word.partOfSpeech}/${word.gender ?? word.aspect ?? '-'}] ${word.id}`,
      ...optionLines(options),
    ]),
  ];
}
