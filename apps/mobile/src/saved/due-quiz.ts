import type { DueQuestion } from '@slovo/core';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { useComposition } from '../composition';
import { logError } from '../diagnostics/log';
import { useSubscribed } from '../opening';

/**
 * The Due Quiz «Перевір себе» over the «Вчу» list: the questions
 * of today, asked again with every Knowledge Mark and every new local day, so
 * an answered Word leaves them. `answer` holds the reader's pick and `settle`
 * marks the Words of every pick held, in the order given; the picks held are
 * settled too when the app leaves the foreground or the list goes away. A
 * Knowledge Mark redraws every screen that reads the marks, so the sheet asks
 * its Words without one on each tap (owner's screen recording, 10.12: a pick
 * and «Далі» answered ~70 ms late). No questions with the `dueQuiz` Feature
 * Switch off.
 */
export function useDueQuiz(): {
  questions: readonly DueQuestion[];
  answer: (question: DueQuestion, option: number) => void;
  settle: () => void;
} {
  const { knowledge, dueQuiz } = useComposition();
  const marks = useSubscribed(knowledge, ({ state }) => state);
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
  }, [dueQuiz, marks]);

  const held = useRef<{ question: DueQuestion; option: number }[]>([]);
  // The Due Quiz of the opening drawn now: an opening reopened meanwhile marks the Words in its own.
  const quiz = useRef(dueQuiz);
  useLayoutEffect(() => {
    quiz.current = dueQuiz;
  }, [dueQuiz]);
  const settle = useCallback(() => {
    const picks = held.current;
    held.current = [];
    // One after another, as the reader picked them.
    void picks.reduce(
      (before, { question, option }) =>
        before.then(() =>
          quiz.current.answer(question, option).then(
            () => undefined,
            (error: unknown) => {
              logError('Could not mark a Word from the Due Quiz', error);
            },
          ),
        ),
      Promise.resolve(),
    );
  }, []);
  useEffect(() => {
    const leaving = AppState.addEventListener('change', (state) => {
      if (state !== 'active') settle();
    });
    return () => {
      leaving.remove();
      settle();
    };
  }, [settle]);
  const answer = (question: DueQuestion, option: number) => {
    held.current.push({ question, option });
  };
  return { questions, answer, settle };
}
