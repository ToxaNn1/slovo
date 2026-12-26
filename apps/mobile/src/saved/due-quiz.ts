import type { DueQuestion } from '@slovo/core';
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

/** The key of the picks held in the app-level store, so a pick survives an app kill. */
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

/** The picks a run before held and never marked; none when they can't be read. */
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
 * Switch off.
 */
export function useDueQuiz(store: AppStore = deviceAppStore): {
  questions: readonly DueQuestion[];
  answer: (question: DueQuestion, option: number) => void;
  settle: () => void;
} {
  const { knowledge, ownWords, dueQuiz } = useComposition();
  const marks = useSubscribed(knowledge, ({ state }) => state);
  const words = useSubscribed(ownWords, ({ list }) => list);
  const [questions, setQuestions] = useState<readonly DueQuestion[]>([]);
  useEffect(() => {
    let current = true;
    dueQuiz.questions().then(
      (asked) => {
        if (current) setQuestions(asked);
      },
      (error: unknown) => {
        logError('Could not ask the Due Quiz', error);
      },
    );
    return () => {
      current = false;
    };
  }, [dueQuiz, marks, words]);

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
    void quiz.current
      .answerAll(picks)
      .catch((error: unknown) => {
        logError('Could not mark the Words from the Due Quiz', error);
        // Held again, ahead of the picks made meanwhile, for the next settle; a Word no longer due is skipped then.
        held.current = [...picks, ...held.current];
      })
      .finally(() => {
        // Kept until marked, so an app killed meanwhile marks them on its next run.
        store.set(HELD, JSON.stringify(held.current));
      });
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
  const answer = (question: DueQuestion, option: number) => {
    held.current = [...held.current, { question, option }];
    store.set(HELD, JSON.stringify(held.current));
  };
  return { questions, answer, settle };
}
