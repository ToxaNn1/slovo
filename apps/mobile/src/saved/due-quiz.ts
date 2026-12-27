import { dueQuestionId, type DueQuestion } from '@slovo/core';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { z } from 'zod';

import { useComposition } from '../composition';
import { logError } from '../diagnostics/log';
import type { AppStore } from '../edition/active-edition';
import { deviceAppStore } from '../edition/device-app-store';
import { useSubscribed } from '../opening';

/** A pick of the reader's in the Due Quiz, not yet marked. */
interface HeldPick {
  readonly question: DueQuestion;
  readonly option: number;
}

/** The key of the picks not yet marked in the app-level store, those being marked too, so a pick survives an app kill. */
const HELD = 'dueQuiz.held';

const quiz = { meanings: z.array(z.string()), right: z.number().int() };

const heldPicks = z.array(
  z.object({
    question: z.union([
      z.object({
        kind: z.literal('ownWord'),
        ownWordId: z.string(),
        text: z.string(),
        ...quiz,
      }),
      z.object({
        // A pick held by an app before Own Words names no kind.
        kind: z.literal('word').default('word'),
        wordId: z.string(),
        lemma: z.string(),
        stressedVowels: z.array(z.string()),
        ...quiz,
      }),
    ]),
    option: z.number().int(),
  }),
);

/**
 * What the «Вчу» list shows of the Due Quiz card: none; its place, kept
 * unseen at the height of the Words due while their questions are asked, so
 * the list never moves under it; or the card with the count of the questions.
 */
export type DueCard =
  | { readonly kind: 'none' }
  | { readonly kind: 'kept'; readonly count: number }
  | { readonly kind: 'shown'; readonly count: number };

/** The picks in the store not yet marked; none when they can't be read. */
function readHeld(store: AppStore): HeldPick[] {
  const kept = store.get(HELD);
  if (kept === undefined) return [];
  try {
    const parsed = heldPicks.safeParse(JSON.parse(kept));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

function writeHeld(store: AppStore, picks: readonly HeldPick[]): void {
  store.set(HELD, JSON.stringify(picks));
}

/**
 * The Due Quiz «Перевір себе» over the «Вчу» list: the questions
 * of today, asked again with every Knowledge Mark and every new local day, so
 * an answered Word leaves them. `answer` holds the reader's pick and `settle`
 * marks the Words of every pick held as one change, in the order given, so
 * the list redraws once (a mark at a time redrew it as a cascade, 10.12); the
 * picks held are settled too when the app leaves the foreground or the list
 * goes away. A Knowledge Mark redraws every screen that reads the marks, so
 * the sheet asks its Words without one on each tap (owner's screen recording,
 * 10.12: a pick and «Далі» answered ~70 ms late). Each pick held is kept in
 * the app-level store as well, so a pick the app was killed before marking is
 * marked once the list opens again. No questions with the `dueQuiz` Feature
 * Switch off. A list opened again draws the questions asked last at once,
 * without the Words answered since, and asks again behind them; until the
 * first are asked, `card` keeps the card's place by the Words due, and gives
 * it back if they can't be asked.
 */
export function useDueQuiz(store: AppStore = deviceAppStore): {
  questions: readonly DueQuestion[];
  card: DueCard;
  answer: (question: DueQuestion, option: number) => void;
  settle: () => void;
} {
  const { knowledge, ownWords, dueQuiz } = useComposition();
  const marks = useSubscribed(knowledge, ({ state }) => state);
  const words = useSubscribed(ownWords, ({ list }) => list);
  // Undefined until this Due Quiz has asked once.
  const [asked, setAsked] = useState(() => ({ dueQuiz, questions: dueQuiz.lastQuestions() }));

  // The picks a run killed before marking them come first.
  const [killed] = useState(() => readHeld(store));
  const held = useRef<HeldPick[]>(killed);
  // The Due Quiz of the opening drawn now: an opening reopened meanwhile marks the Words in its own.
  const quiz = useRef(dueQuiz);
  useLayoutEffect(() => {
    quiz.current = dueQuiz;
  }, [dueQuiz]);
  const settle = useCallback(() => {
    const picks = held.current;
    if (picks.length === 0) return;
    held.current = [];
    const of = quiz.current;
    const marked = of.answerAll(picks);
    /** The questions left as the picks are being marked, and all again if that fails. */
    const redraw = () => {
      setAsked({ dueQuiz: of, questions: of.lastQuestions() });
    };
    redraw();
    marked.then(
      () => {
        // Only these leave the store: the picks made meanwhile, here or in a list opened again, stay for their own marks.
        const done = new Set(picks.map(({ question }) => dueQuestionId(question)));
        writeHeld(
          store,
          readHeld(store).filter(({ question }) => !done.has(dueQuestionId(question))),
        );
      },
      (error: unknown) => {
        logError('Could not mark the Words from the Due Quiz', error);
        redraw();
        // Held again, ahead of the picks made meanwhile, for the next settle; a Word no longer due is skipped then.
        held.current = [...picks, ...held.current];
      },
    );
  }, [store]);
  useEffect(() => {
    settle();
    const leaving = AppState.addEventListener('change', (state) => {
      if (state !== 'active') settle();
    });
    return () => {
      leaving.remove();
      settle();
    };
  }, [settle]);
  // After the settle above, so a pick held from before is not asked again.
  useEffect(() => {
    let current = true;
    dueQuiz.questions().then(
      (questions) => {
        if (current) setAsked({ dueQuiz, questions });
      },
      (error: unknown) => {
        logError('Could not ask the Due Quiz', error);
        // The questions asked before stay; with none, the card's place goes until the next mark asks again.
        if (current) setAsked({ dueQuiz, questions: dueQuiz.lastQuestions() ?? [] });
      },
    );
    return () => {
      current = false;
    };
  }, [dueQuiz, marks, words]);
  const answer = (question: DueQuestion, option: number) => {
    // A Word asked again after its mark failed still has the pick of before held: the new one takes its place.
    const id = dueQuestionId(question);
    const withPick = (picks: readonly HeldPick[]) => [
      ...picks.filter((pick) => dueQuestionId(pick.question) !== id),
      { question, option },
    ];
    held.current = withPick(held.current);
    writeHeld(store, withPick(readHeld(store)));
  };
  // The questions of an opening reopened meanwhile are not this one's.
  const questions = asked.dueQuiz === dueQuiz ? asked.questions : dueQuiz.lastQuestions();
  const due = questions === undefined ? dueQuiz.dueCount() : 0;
  const card: DueCard =
    questions !== undefined && questions.length > 0
      ? { kind: 'shown', count: questions.length }
      : due > 0
        ? { kind: 'kept', count: due }
        : { kind: 'none' };
  return { questions: questions ?? [], card, answer, settle };
}
