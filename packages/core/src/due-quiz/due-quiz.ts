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
import { learningWithOwnWords } from '../own-words/learning-list';
import { ownWordQuiz } from './own-word-quiz';
import type { OwnWords } from '../own-words/own-words';
import type { Knowledge } from '../knowledge/knowledge';
import type { KnowledgeMark } from '../knowledge/knowledge-record';
import { meaningQuiz, type MeaningQuiz } from '../knowledge/meaning-quiz';

/** How long one slice of asking the Words runs before the app gets its turn, in milliseconds, as Search's. */
const SLICE = 8;

/**
 * A question of the Due Quiz: a Word due for Review today, its Lemma written
 * with its Stress as a Word card writes it, the stressed vowels VoiceOver
 * names, and its three meanings.
 */
interface DueWordQuestion extends MeaningQuiz {
  readonly kind: 'word';
  readonly wordId: string;
  readonly lemma: string;
  readonly stressedVowels: readonly string[];
}

/** A question of the Due Quiz about an Own Word, written as the reader wrote it: it has no Stress. */
interface DueOwnWordQuestion extends MeaningQuiz {
  readonly kind: 'ownWord';
  readonly ownWordId: string;
  readonly text: string;
}

export type DueQuestion = DueWordQuestion | DueOwnWordQuestion;

/** The id of the Word or the Own Word asked, one of a kind among the questions. */
export const dueQuestionId = (question: DueQuestion): string =>
  question.kind === 'word' ? question.wordId : question.ownWordId;

/**
 * The Due Quiz «Перевір себе» on the «Вчу» list: the Words due
 * for Review today, each asked as Yesterday asks its Word, and the Own Words due.
 */
export interface DueQuiz {
  /**
   * The questions of today, in the order of the «Вчу» list, the nearest
   * Review first: every eligible Word due today or on a day past, not Hidden,
   * that has three distinct meanings; a Word without them is left out. The
   * meanings of a Word keep their order all the local day. None with the
   * `dueQuiz` Feature Switch off. An Own Word is asked among Words of its part
   * of speech (`ownWordQuiz`). Read afresh on every call, and given without
   * the Words answered while they were read.
   */
  questions(): Promise<readonly DueQuestion[]>;
  /**
   * The questions the latest call of `questions` gave, read at once, without
   * the Words answered since: what a list opened again draws on its first
   * frame. Undefined until a call has given its questions.
   */
  lastQuestions(): readonly DueQuestion[] | undefined;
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
   * meanings changes nothing. The Words of the picks leave the questions and
   * the count at the call, while the marks are still being kept, and are back
   * if that fails; calls run one after another, so picks given twice mark once.
   */
  answerAll(picks: readonly { question: DueQuestion; option: number }[]): Promise<void>;
  /**
   * How many Words and Own Words are due today, read at once with nothing
   * asked: the questions are at most as many, and as many while each
   * may be asked, so a screen keeps the card's place by it until they come.
   * None with the `dueQuiz` Feature Switch off.
   */
  dueCount(): number;
}

/** Opens the Due Quiz over the Knowledge Marks and the Entries, for the Core composition. */
export function openDueQuiz({
  edition,
  knowledge,
  ownWords,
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
  ownWords: Pick<OwnWords, 'list' | 'mark'>;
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

  /** The picks of each `answerAll` still being kept. */
  const keeping = new Set<readonly { readonly question: DueQuestion }[]>();
  /** Whether the Word or the Own Word has a pick being kept, so it is as good as answered. */
  const isKept = (id: string) =>
    [...keeping].some((picks) => picks.some(({ question }) => dueQuestionId(question) === id));

  /** The Words and the Own Words due today, in the order of the «Вчу» list, those with a pick being kept too. */
  const dueItems = () => {
    if (!edition.isFeatureEnabled('dueQuiz')) return [];
    return learningWithOwnWords(
      knowledge.state.learning,
      edition.isFeatureEnabled('knowledge') ? ownWords.list : [],
    ).filter(
      (item) =>
        item.daysUntilReview <= 0 && (item.kind === 'ownWord' || item.entry.row.kind === 'word'),
    );
  };

  /**
   * The calls of `questions` so far, and what the latest of those done asked:
   * the Words with a pick being kept too, so one whose mark fails is back.
   */
  let calls = 0;
  let last: { readonly call: number; readonly questions: readonly DueQuestion[] } | undefined;

  async function questions(): Promise<readonly DueQuestion[]> {
    calls += 1;
    const call = calls;
    const asked = await ask();
    // An earlier call done after a later one is out of date.
    if (last === undefined || last.call < call) last = { call, questions: asked };
    return unanswered(last.questions);
  }

  const lastQuestions = () => (last === undefined ? undefined : unanswered(last.questions));

  /** The questions whose Words are still due and have no pick being kept. */
  function unanswered(asked: readonly DueQuestion[]): readonly DueQuestion[] {
    const due = dueIds();
    return asked.filter((question) => {
      const id = dueQuestionId(question);
      return due.has(id) && !isKept(id);
    });
  }

  async function ask(): Promise<readonly DueQuestion[]> {
    const due = dueItems();
    if (due.length === 0) return [];
    const [eligible, underCeiling, rows] = await Promise.all([
      entries.eligibleOfKind('word').then(eligibleInGames),
      entries.wordsInRarityRange().then(ofGames),
      due.some(({ kind }) => kind === 'ownWord')
        ? entries.eligibleOfKind('word', ['synonymRow'])
        : undefined,
    ]);
    const synonymRows = (rows === undefined || 'refusal' in rows ? [] : rows.entries).filter(
      (entry) => entry.kind === 'synonymRow',
    );
    // Own Words are asked also when no Word may be.
    const wordOf = new Map<string, Word>(
      ('refusal' in eligible ? [] : eligible.entries).flatMap((entry) =>
        entry.kind === 'word' ? [[entry.id, entry]] : [],
      ),
    );
    const pool = poolOf(underCeiling.filter((word) => !hiddenEntries.has(word.id)));
    const today = todayKey(clock);
    const questionOf = (item: (typeof due)[number]): DueQuestion[] => {
      if (item.kind === 'ownWord') {
        const { ownWordId, text } = item.word;
        const random = seeded(`dueQuiz:${today}:${ownWordId}`);
        const quiz = ownWordQuiz(item.word, pool, synonymRows, random, comparison);
        return quiz === undefined ? [] : [{ kind: 'ownWord', ownWordId, text, ...quiz }];
      }
      const word = wordOf.get(item.entry.entryId);
      if (word === undefined) return [];
      const keyed = meaningQuiz(word, pool, seeded(`dueQuiz:${today}:${word.id}`), comparison);
      if (keyed === undefined) return [];
      const question: DueQuestion = {
        kind: 'word',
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

  /** Tells Analytics the pick of a Word; of an Own Word nothing goes, not even its id. */
  function track(question: DueQuestion, option: number, mark: KnowledgeMark): void {
    if (question.kind === 'ownWord') return;
    trackPick(analytics, {
      mode: 'due-quiz',
      entryId: question.wordId,
      keys: keysOf.get(question) ?? [],
      chosen: option,
      right: mark === 'known',
    });
  }

  /** The ids due today: `review` is shown of an Own Word exactly while it is due. */
  const dueIds = () =>
    new Set([
      ...knowledge.state.due,
      ...ownWords.list.filter(({ shown }) => shown === 'review').map(({ ownWordId }) => ownWordId),
    ]);

  async function answer(question: DueQuestion, option: number): Promise<KnowledgeMark | undefined> {
    if (!dueIds().has(dueQuestionId(question))) return undefined;
    const mark = markOf(question, option);
    if (mark === undefined) return undefined;
    if (question.kind === 'ownWord') await ownWords.mark(question.ownWordId, mark);
    else await knowledge.set(question.wordId, mark);
    track(question, option, mark);
    return mark;
  }

  /** The `answerAll` before, done or failed. */
  let before: Promise<unknown> = Promise.resolve();

  function answerAll(picks: readonly { question: DueQuestion; option: number }[]): Promise<void> {
    keeping.add(picks);
    const marked = before
      .then(() => markAll(picks))
      .finally(() => {
        keeping.delete(picks);
      });
    before = marked.catch(() => undefined);
    return marked;
  }

  async function markAll(
    picks: readonly { question: DueQuestion; option: number }[],
  ): Promise<void> {
    const due = dueIds();
    const marked = picks.flatMap(({ question, option }) => {
      const mark = markOf(question, option);
      if (mark === undefined || !due.delete(dueQuestionId(question))) return [];
      return [{ question, option, mark }];
    });
    if (marked.length === 0) return;
    const ofWords = marked.flatMap(({ question, mark }) =>
      question.kind === 'word' ? [{ entryId: question.wordId, mark }] : [],
    );
    if (ofWords.length > 0) await knowledge.setAll(ofWords);
    for (const { question, mark } of marked) {
      if (question.kind === 'ownWord') await ownWords.mark(question.ownWordId, mark);
    }
    for (const { question, option, mark } of marked) track(question, option, mark);
  }

  const dueCount = () =>
    dueItems().filter(
      (item) => !isKept(item.kind === 'ownWord' ? item.word.ownWordId : item.entry.entryId),
    ).length;

  return { questions, lastQuestions, answer, answerAll, dueCount };
}
