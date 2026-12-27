import type { Word } from '@slovo/contracts';

import type { Analytics } from '../analytics/analytics';
import type { Edition } from '../edition/edition';
import type { Entries } from '../entries/entries';
import { eligibleInGames, ofGames } from '../entries/in-games';
import { renderStress, stressedVowelsOf } from '../entries/stress';
import { trackPick } from '../analytics/pick-answered';
import { todayKey } from '../local-date';
import type { HiddenEntries } from '../mix/hidden-entries';
import type { Clock, Random } from '../ports';
import type { TextComparison } from '../text/text-comparison';
import type { Knowledge } from './knowledge';
import type { KnowledgeMark } from './knowledge-record';
import { meaningQuiz, type MeaningQuiz } from './meaning-quiz';

/** How long one slice of asking the Words runs before the app gets its turn, in milliseconds, as Search's. */
const SLICE = 8;

/**
 * A question of the Due Quiz: a Word due for Review today, its Lemma written
 * with its Stress as a Word card writes it, the stressed vowels VoiceOver
 * names, and its three meanings.
 */
export interface DueQuestion extends MeaningQuiz {
  readonly wordId: string;
  readonly lemma: string;
  readonly stressedVowels: readonly string[];
}

/**
 * The Due Quiz «Перевір себе» on the «Вчу» list: the Words due
 * for Review today, each asked as Yesterday asks its Word.
 */
export interface DueQuiz {
  /**
   * The questions of today, in the order of the «Вчу» list, the nearest
   * Review first: every eligible Word due today or on a day past, not Hidden,
   * that has three distinct meanings; a Word without them is left out. The
   * meanings of a Word keep their order all the local day. None with the
   * `dueQuiz` Feature Switch off. Read afresh on every call.
   */
  questions(): Promise<readonly DueQuestion[]>;
  /**
   * The reader picks the meaning `option` of `question`: the right one marks
   * the Word Known, any other Unknown, as its card's «Знаю» and «Не знаю» do,
   * so it is no longer due today. Resolves the mark, or nothing when the
   * Word is no longer due (answered already) or the option is not one of its
   * meanings.
   */
  answer(question: DueQuestion, option: number): Promise<KnowledgeMark | undefined>;
  /**
   * The reader's picks, in the order picked, marked as one change of the
   * Knowledge Marks (`Knowledge.setAll`), so a screen that reads them redraws
   * once. Each marks its Word as `answer` does; a pick of a Word no longer
   * due, answered already or picked twice, or of an option outside its
   * meanings changes nothing.
   */
  answerAll(picks: readonly { question: DueQuestion; option: number }[]): Promise<void>;
  /**
   * How many Words are due today, read at once from the Knowledge Marks with
   * nothing asked: the questions are at most as many, and as many while each
   * may be asked, so a screen keeps the card's place by it until they come.
   * None with the `dueQuiz` Feature Switch off.
   */
  dueCount(): number;
}

/** Opens the Due Quiz over the Knowledge Marks and the Entries, for the Core composition. */
export function openDueQuiz({
  edition,
  knowledge,
  entries,
  hiddenEntries,
  comparison,
  clock,
  seeded,
  analytics,
  turns,
}: {
  edition: Pick<Edition, 'isFeatureEnabled'>;
  knowledge: Pick<Knowledge, 'state' | 'set' | 'setAll'>;
  entries: Pick<Entries, 'eligibleOfKind' | 'wordsInRarityRange'>;
  hiddenEntries: Pick<HiddenEntries, 'has'>;
  /** The Edition's text comparison, which tells the meanings apart and fits Distractors to the Word's form. */
  comparison: Pick<TextComparison, 'key' | 'isReflexive' | 'lowerCase'>;
  clock: Clock;
  /** The random port of a seed, which orders a Word's meanings the same all its day. */
  seeded: (seed: string) => Random;
  /** Where each meaning picked goes as `pickAnswered` (ticket #2617). */
  analytics?: Pick<Analytics, 'track'>;
  /**
   * The clock a slice of asking is timed by and the pause that gives the app
   * its turn between slices, as Search's; without them, in one piece.
   */
  turns?: { readonly clock: Pick<Clock, 'now'>; readonly pause: () => Promise<void> } | undefined;
}): DueQuiz {
  /** The key of each meaning of a question asked, which `pickAnswered` names the meanings by. */
  const keysOf = new WeakMap<DueQuestion, readonly string[]>();
  /**
   * The Distractors of the last call, kept while they are the same Words in
   * the same order: what `meaningQuiz` reads of them is kept per list, so it
   * is worked out once, not on every call.
   */
  let lastPool: readonly Word[] = [];
  const poolOf = (words: readonly Word[]): readonly Word[] => {
    const same =
      words.length === lastPool.length && words.every((word, place) => word === lastPool[place]);
    if (!same) lastPool = words;
    return lastPool;
  };

  async function questions(): Promise<readonly DueQuestion[]> {
    if (!edition.isFeatureEnabled('dueQuiz')) return [];
    const due = knowledge.state.learning.filter(
      ({ daysUntilReview, row }) => daysUntilReview <= 0 && row.kind === 'word',
    );
    if (due.length === 0) return [];
    const [eligible, underCeiling] = await Promise.all([
      entries.eligibleOfKind('word').then(eligibleInGames),
      entries.wordsInRarityRange().then(ofGames),
    ]);
    if ('refusal' in eligible) return [];
    const wordOf = new Map<string, Word>(
      eligible.entries.flatMap((entry) => (entry.kind === 'word' ? [[entry.id, entry]] : [])),
    );
    const pool = poolOf(underCeiling.filter((word) => !hiddenEntries.has(word.id)));
    const today = todayKey(clock);
    const questionOf = ({ entryId }: (typeof due)[number]): DueQuestion[] => {
      const word = wordOf.get(entryId);
      if (word === undefined) return [];
      const keyed = meaningQuiz(word, pool, seeded(`dueQuiz:${today}:${word.id}`), comparison);
      if (keyed === undefined) return [];
      const question: DueQuestion = {
        wordId: word.id,
        lemma: renderStress(word),
        stressedVowels: stressedVowelsOf(word),
        ...keyed.quiz,
      };
      keysOf.set(question, keyed.keys);
      return [question];
    };
    return inTurns(due, questionOf);
  }

  /** The questions of the items in their order, the app getting its turn once a slice has taken `SLICE`. */
  async function inTurns<T>(
    items: readonly T[],
    questionOf: (item: T) => readonly DueQuestion[],
  ): Promise<readonly DueQuestion[]> {
    const asked: DueQuestion[] = [];
    let sliceStarted = turns?.clock.now().getTime() ?? 0;
    for (const item of items) {
      if (turns !== undefined && turns.clock.now().getTime() - sliceStarted >= SLICE) {
        await turns.pause();
        sliceStarted = turns.clock.now().getTime();
      }
      asked.push(...questionOf(item));
    }
    return asked;
  }

  /** The mark of the pick, or nothing for an option outside the question's meanings. */
  function markOf(question: DueQuestion, option: number): KnowledgeMark | undefined {
    if (!Number.isInteger(option) || option < 0 || option >= question.meanings.length) {
      return undefined;
    }
    return option === question.right ? 'known' : 'unknown';
  }

  function track(question: DueQuestion, option: number, mark: KnowledgeMark): void {
    trackPick(analytics, {
      mode: 'due-quiz',
      entryId: question.wordId,
      keys: keysOf.get(question) ?? [],
      chosen: option,
      right: mark === 'known',
    });
  }

  async function answer(question: DueQuestion, option: number): Promise<KnowledgeMark | undefined> {
    if (!knowledge.state.due.includes(question.wordId)) return undefined;
    const mark = markOf(question, option);
    if (mark === undefined) return undefined;
    await knowledge.set(question.wordId, mark);
    track(question, option, mark);
    return mark;
  }

  async function answerAll(
    picks: readonly { question: DueQuestion; option: number }[],
  ): Promise<void> {
    const due = new Set(knowledge.state.due);
    const marked = picks.flatMap(({ question, option }) => {
      const mark = markOf(question, option);
      if (mark === undefined || !due.delete(question.wordId)) return [];
      return [{ question, option, mark }];
    });
    if (marked.length === 0) return;
    await knowledge.setAll(
      marked.map(({ question, mark }) => ({ entryId: question.wordId, mark })),
    );
    for (const { question, option, mark } of marked) track(question, option, mark);
  }

  /** The Words due as `questions` reads them, counted. */
  const dueCount = () =>
    edition.isFeatureEnabled('dueQuiz')
      ? knowledge.state.learning.filter(
          ({ daysUntilReview, row }) => daysUntilReview <= 0 && row.kind === 'word',
        ).length
      : 0;

  return { questions, answer, answerAll, dueCount };
}
