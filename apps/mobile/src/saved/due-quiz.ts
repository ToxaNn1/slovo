import type { DueQuestion, DueQuizState } from '@slovo/core';
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { useComposition } from '../composition';
import { logError } from '../diagnostics/log';
import { useSubscribed } from '../opening';

/**
 * What the «Вчу» list shows of the Due Quiz card: none; its place, kept
 * unseen at the height of the Words due while their questions are asked, so
 * the list never moves under it; or the card with the count of the questions.
 */
export type DueCard =
  | { readonly kind: 'none' }
  | { readonly kind: 'kept'; readonly count: number }
  | { readonly kind: 'shown'; readonly count: number };

const NO_QUESTIONS: readonly DueQuestion[] = [];

function cardOf(state: DueQuizState): DueCard {
  switch (state.kind) {
    case 'none':
      return state;
    case 'asking':
      return { kind: 'kept', count: state.due };
    case 'asked':
      return { kind: 'shown', count: state.questions.length };
  }
}

/**
 * The Due Quiz «Перевір себе» over the «Вчу» list, as the Core's Due Quiz
 * tells it. `answer` gives it the reader's pick and `settle` has it mark the
 * picks held, which happens too as the list opens, for picks an app killed
 * before never marked, as it goes away and as the app leaves the foreground.
 */
export function useDueQuiz(): {
  questions: readonly DueQuestion[];
  card: DueCard;
  answer: (question: DueQuestion, option: number) => void;
  settle: () => void;
} {
  const { dueQuiz } = useComposition();
  const state = useSubscribed(dueQuiz, (quiz) => quiz.state);
  // The Due Quiz of the opening drawn now. A reopen, which may come under the open sheet, settles
  // nothing by itself: the marks would redraw the list, which holds up the sheet's taps.
  const quiz = useRef(dueQuiz);
  useLayoutEffect(() => {
    quiz.current = dueQuiz;
  }, [dueQuiz]);
  const settle = useCallback(() => {
    quiz.current.keepPicks().catch((error: unknown) => {
      logError('Could not mark the Words from the Due Quiz', error);
    });
  }, []);
  useEffect(() => {
    settle();
    const leaving = AppState.addEventListener('change', (next) => {
      if (next !== 'active') settle();
    });
    return () => {
      leaving.remove();
      settle();
    };
  }, [settle]);
  return {
    questions: state.kind === 'asked' ? state.questions : NO_QUESTIONS,
    card: cardOf(state),
    answer: (question, option) => {
      dueQuiz.pick(question, option);
    },
    settle,
  };
}
