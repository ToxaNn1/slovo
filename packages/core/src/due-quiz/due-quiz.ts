import type { Word } from '@slovo/contracts';

import type { Analytics } from '../analytics/analytics';
import type { Edition } from '../edition/edition';
import type { Entries } from '../entries/entries';
import { eligibleInGames, ofGames } from '../entries/in-games';
import { renderStress, stressedVowelsOf } from '../entries/stress';
import { trackPick } from '../analytics/pick-answered';
import { todayKey } from '../local-date';
import type { HiddenEntries } from '../mix/hidden-entries';
import { createSubscribers } from '../in-turn';
import type { Clock, DueQuizPicksPort, Random } from '../ports';
import type { TextComparison } from '../text/text-comparison';
import { learningWithOwnWords } from '../own-words/learning-list';
import { dueQuestionId, heldPicksOf, type DueQuestion, type HeldPick } from './held-picks';
import { ownWordQuiz } from './own-word-quiz';
import type { OwnWords } from '../own-words/own-words';
import type { Knowledge } from '../knowledge/knowledge';
import type { KnowledgeMark } from '../knowledge/knowledge-record';
import { meaningQuiz } from '../knowledge/meaning-quiz';

/** How long one slice of asking the Words runs before the app gets its turn, in milliseconds, as Search's. */
const SLICE = 8;

/**
 * What the «Вчу» list shows of the Due Quiz now: nothing; the count of the
 * Words due whose questions are still being asked, so the list keeps their
 * card's place; or the questions, at least one.
 */
export type DueQuizState =
  | { readonly kind: 'none' }
  | { readonly kind: 'asking'; readonly due: number }
  | { readonly kind: 'asked'; readonly questions: readonly DueQuestion[] };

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
   * of speech (`ownWordQuiz`).
   *
   * Read at once: the questions asked last, without the Words answered since
   * and those whose picks are being kept. Until the first are asked, the count
   * of the Words due; nothing when they can't be asked, until the next change
   * asks again. The same object until it changes.
   */
  readonly state: DueQuizState;
  /**
   * Tells of each change of `state`. While anyone listens, the questions are
   * asked afresh: at the first listener, and with every change of the
   * Knowledge Marks or the Own Words and every new local day.
   */
  subscribe(listener: () => void): () => void;
  /**
   * The reader picks the meaning `option` of `question`. The pick is held on
   * this device, also through an app kill, in place of one held for the same
   * Word, and marks nothing until `keepPicks`, so no screen redraws under the
   * reader's tap.
   */
  pick(question: DueQuestion, option: number): void;
  /**
   * Marks the Words of the picks held, in the order picked: the right meaning
   * marks its Word Known, any other Unknown, as its card's «Знаю» and «Не
   * знаю» do. The Words are one change of the Knowledge Marks
   * (`Knowledge.setAll`), so a screen that reads them redraws once. A pick of
   * a Word no longer due, or of an option outside its meanings, is let go. The
   * Words leave `state` at the call, while the marks are still being kept. One
   * whose mark fails is back and its pick stays held for the next call, while
   * the others are marked all the same; it then rejects with the first
   * failure. Calls run one after another, so no pick marks twice.
   */
  keepPicks(): Promise<void>;
}

const NONE: DueQuizState = { kind: 'none' };

/** Whether the two show the same, so the reader's screen keeps the one it has. */
function sameState(one: DueQuizState, other: DueQuizState): boolean {
  if (one.kind === 'asking') return other.kind === 'asking' && one.due === other.due;
  if (one.kind === 'none' || other.kind !== 'asked') return one.kind === other.kind;
  return (
    one.questions.length === other.questions.length &&
    one.questions.every((question, place) => question === other.questions[place])
  );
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
  picks,
  reportError,
  turns,
}: {
  edition: Pick<Edition, 'isFeatureEnabled'>;
  knowledge: Pick<Knowledge, 'state' | 'setAll' | 'subscribe'>;
  ownWords: Pick<OwnWords, 'list' | 'mark' | 'subscribe'>;
  entries: Pick<Entries, 'eligibleOfKind' | 'wordsInRarityRange'>;
  hiddenEntries: Pick<HiddenEntries, 'has'>;
  /** The Edition's text comparison, which tells the meanings apart and fits Distractors to the Word's form. */
  comparison: Pick<TextComparison, 'key' | 'isReflexive' | 'lowerCase'>;
  clock: Clock;
  /** The random port of a seed, which orders a Word's meanings the same all its day. */
  seeded: (seed: string) => Random;
  /** Where each meaning picked goes as `pickAnswered` (ticket #2617). */
  analytics?: Pick<Analytics, 'track'>;
  /** Where the picks not yet marked stay on this device. */
  picks: DueQuizPicksPort;
  /** Hears why the questions could not be asked. */
  reportError: (error: unknown) => void;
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

  const held = heldPicksOf(picks);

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
   * The asks so far, and what the latest of those done asked: the Words with a
   * pick being kept too, so one whose mark fails is back.
   */
  let asks = 0;
  let last: { readonly ask: number; readonly questions: readonly DueQuestion[] } | undefined;
  /** Whether the latest ask done failed. */
  let failed = false;
  const subscribers = createSubscribers();

  /** Asks afresh and tells the listeners, unless a later ask is done already. */
  async function askAgain(): Promise<void> {
    asks += 1;
    const ask = asks;
    try {
      const questions = await askDue();
      if (last !== undefined && last.ask > ask) return;
      last = { ask, questions };
      failed = false;
    } catch (error) {
      failed = true;
      reportError(error);
    }
    subscribers.tell();
  }

  /** The state given last, given again while nothing in it changed. */
  let given: DueQuizState = NONE;

  function stateNow(): DueQuizState {
    if (last !== undefined) {
      const due = dueIds();
      const questions = last.questions.filter((question) => {
        const id = dueQuestionId(question);
        return due.has(id) && !held.isKeeping(id);
      });
      return questions.length === 0 ? NONE : { kind: 'asked', questions };
    }
    if (failed) return NONE;
    const due = dueItems().filter(
      (item) => !held.isKeeping(item.kind === 'ownWord' ? item.word.ownWordId : item.entry.entryId),
    ).length;
    return due === 0 ? NONE : { kind: 'asking', due };
  }

  async function askDue(): Promise<readonly DueQuestion[]> {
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

  /** The ids due today: `review` is shown of an Own Word exactly while it is due. */
  const dueIds = () =>
    new Set([
      ...knowledge.state.due,
      ...ownWords.list.filter(({ shown }) => shown === 'review').map(({ ownWordId }) => ownWordId),
    ]);

  /**
   * Lets the picks go and tells Analytics each pick of a Word; of an Own Word
   * nothing goes, not even its id.
   */
  function marked(done: readonly HeldPick[]): void {
    held.letGo(new Set(done.map(({ question }) => dueQuestionId(question))));
    for (const { question, option, keys } of done) {
      if (question.kind === 'ownWord') continue;
      const right = option === question.right;
      trackPick(analytics, {
        mode: 'due-quiz',
        entryId: question.wordId,
        keys,
        chosen: option,
        right,
      });
    }
  }

  async function markAll(all: readonly HeldPick[]): Promise<void> {
    const due = dueIds();
    const toMark = all.flatMap((pick) => {
      const mark = markOf(pick.question, pick.option);
      return mark === undefined || !due.has(dueQuestionId(pick.question)) ? [] : [{ pick, mark }];
    });
    const skipped = all.filter((pick) => !toMark.some((each) => each.pick === pick));
    if (skipped.length > 0) {
      held.letGo(new Set(skipped.map(({ question }) => dueQuestionId(question))));
    }
    const failures: unknown[] = [];
    /** Lets each pick go as soon as it is marked, so a failure after it never marks it again on a later day. */
    async function attempt(of: readonly HeldPick[], mark: () => Promise<void>): Promise<void> {
      try {
        await mark();
        marked(of);
      } catch (error) {
        failures.push(error);
        const left = dueIds();
        marked(of.filter(({ question }) => !left.has(dueQuestionId(question))));
      }
    }
    const ofWords = toMark.flatMap(({ pick, mark }) =>
      pick.question.kind === 'word' ? [{ pick, entryId: pick.question.wordId, mark }] : [],
    );
    if (ofWords.length > 0) {
      await attempt(
        ofWords.map(({ pick }) => pick),
        () => knowledge.setAll(ofWords.map(({ entryId, mark }) => ({ entryId, mark }))),
      );
    }
    for (const { pick, mark } of toMark) {
      const { question } = pick;
      if (question.kind !== 'ownWord') continue;
      await attempt([pick], () => ownWords.mark(question.ownWordId, mark));
    }
    if (failures.length > 0) throw failures[0];
  }

  /** What asks again while anyone listens, stopped with the last listener. */
  let listeners = 0;
  let stopFollowing: () => void = () => undefined;

  function follow(): void {
    failed = false;
    const changed = () => {
      subscribers.tell();
      void askAgain();
    };
    const stops = [
      knowledge.subscribe(changed),
      ownWords.subscribe(changed),
      held.subscribe(subscribers.tell),
    ];
    stopFollowing = () => {
      for (const stop of stops) stop();
    };
    void askAgain();
  }

  return {
    get state() {
      const now = stateNow();
      if (!sameState(now, given)) given = now;
      return given;
    },
    subscribe(listener) {
      const stop = subscribers.subscribe(listener);
      listeners += 1;
      if (listeners === 1) follow();
      let stopped = false;
      return () => {
        if (stopped) return;
        stopped = true;
        stop();
        listeners -= 1;
        if (listeners === 0) stopFollowing();
      };
    },
    pick(question, option) {
      held.hold({ question, option, keys: keysOf.get(question) ?? [] });
    },
    keepPicks: () => held.keep(markAll),
  };
}
