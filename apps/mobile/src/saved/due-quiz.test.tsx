import { describe, expect, it, jest } from '@jest/globals';
import type { UserStateFacts } from '@slovo/core';
import { AppState } from 'react-native';

import type { AppStore } from '../edition/active-edition';
import { renderOverComposition, settled } from '../hook-test/test-support';
import { dueQuizPicksIn } from './device-due-quiz-picks';
import { useDueQuiz, type DueCard } from './due-quiz';

/** An app-level store in memory. */
function memoryStore(): AppStore {
  const kept = new Map<string, string>();
  return {
    get: (key) => kept.get(key),
    set: (key, value) => void kept.set(key, value),
  };
}

describe('the Due Quiz hook', () => {
  it('asks nothing while nothing is due', async () => {
    const { composition, hook } = await renderOverComposition(() => useDueQuiz());

    await settled(() => composition.knowledge.set('w_one', 'unknown'));

    expect(hook.result.current.questions).toEqual([]);
  });

  it('shows no card while nothing is due, from the first frame', async () => {
    const frames: DueCard[] = [];
    const { hook } = await renderOverComposition(() => {
      const quiz = useDueQuiz();
      frames.push(quiz.card);
      return quiz;
    });
    await settled(() => undefined);

    expect(frames[0]).toEqual({ kind: 'none' });
    expect(hook.result.current.card).toEqual({ kind: 'none' });
  });

  it('keeps the card’s place from the first frame, then shows the count of the questions it asks', async () => {
    const frames: DueCard[] = [];
    const { hook } = await renderOverComposition(
      () => {
        const quiz = useDueQuiz();
        frames.push(quiz.card);
        return quiz;
      },
      {
        knowledge: {
          w_one: { mark: 'unknown', step: 1, reviewDay: '2026-10-13', learned: false },
          w_two: { mark: 'unknown', step: 1, reviewDay: '2026-10-13', learned: false },
        },
      },
    );
    await settled(() => undefined);

    expect(frames[0]).toEqual({ kind: 'kept', count: 2 });
    expect(hook.result.current.card).toEqual({ kind: 'shown', count: 2 });
    expect(hook.result.current.questions).toHaveLength(2);
  });

  it('asks a Word due today and lets it go once the answer is settled', async () => {
    const { composition, hook } = await renderOverComposition(() => useDueQuiz(), {
      knowledge: { w_one: { mark: 'unknown', step: 1, reviewDay: '2026-10-13', learned: false } },
    });
    await settled(() => undefined);

    const [question] = hook.result.current.questions;
    expect(hook.result.current.questions).toHaveLength(1);
    expect(question).toMatchObject({ kind: 'word', lemma: 'one' });
    expect(question?.meanings[question.right]).toBe('The meaning of one.');

    await settled(() => {
      if (question !== undefined) hook.result.current.answer(question, question.right);
    });
    // A pick held marks nothing: no screen redraws under the sheet's tap.
    expect(hook.result.current.questions).toHaveLength(1);
    expect(composition.knowledge.state.due).toEqual(['w_one']);

    await settled(() => {
      hook.result.current.settle();
    });

    expect(hook.result.current.questions).toEqual([]);
    expect(composition.knowledge.state.due).toEqual([]);
  });

  it('marks the Words of every pick held as one change, so the list redraws once', async () => {
    const { composition, hook } = await renderOverComposition(() => useDueQuiz(), {
      knowledge: {
        w_one: { mark: 'unknown', step: 1, reviewDay: '2026-10-13', learned: false },
        w_two: { mark: 'unknown', step: 1, reviewDay: '2026-10-13', learned: false },
      },
    });
    await settled(() => undefined);
    const { questions } = hook.result.current;
    expect(questions).toHaveLength(2);
    let told = 0;
    composition.knowledge.subscribe(() => {
      told += 1;
    });

    await settled(() => {
      for (const question of questions) hook.result.current.answer(question, question.right);
    });
    await settled(() => {
      hook.result.current.settle();
    });

    expect(told).toBe(1);
    expect(composition.knowledge.state.due).toEqual([]);
  });

  it('keeps a pick held through an app kill and marks its Word on the next run', async () => {
    const facts: UserStateFacts = {
      knowledge: { w_one: { mark: 'unknown', step: 1, reviewDay: '2026-10-13', learned: false } },
    };
    const store = memoryStore();
    const killed = await renderOverComposition(() => useDueQuiz(), facts, {
      dueQuizPicks: dueQuizPicksIn(store),
    });
    await settled(() => undefined);
    const [question] = killed.hook.result.current.questions;
    await settled(() => {
      if (question !== undefined) killed.hook.result.current.answer(question, question.right);
    });
    expect(killed.composition.knowledge.state.due).toEqual(['w_one']);

    // The next run opens over the user state as it was before the pick was settled.
    const next = await renderOverComposition(() => useDueQuiz(), facts, {
      dueQuizPicks: dueQuizPicksIn(store),
    });
    await settled(() => undefined);

    expect(next.composition.knowledge.state.due).toEqual([]);
    expect(next.composition.knowledge.isKnown('w_one')).toBe(true);
  });

  it('logs marks that could not be kept and marks them at the next settle', async () => {
    const logged = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const { composition, hook } = await renderOverComposition(() => useDueQuiz(), {
      knowledge: { w_one: { mark: 'unknown', step: 1, reviewDay: '2026-10-13', learned: false } },
    });
    await settled(() => undefined);
    const [question] = hook.result.current.questions;
    if (question === undefined) throw new Error('no question');
    jest
      .spyOn(composition.knowledge, 'setAll')
      .mockRejectedValueOnce(new Error('database is locked'));

    await settled(() => {
      hook.result.current.answer(question, question.right);
      hook.result.current.settle();
    });
    expect(logged).toHaveBeenCalledWith(
      'Could not mark the Words from the Due Quiz',
      expect.objectContaining({ message: 'database is locked' }),
    );
    logged.mockRestore();
    expect(composition.knowledge.isKnown('w_one')).toBe(false);

    await settled(() => {
      hook.result.current.settle();
    });
    expect(composition.knowledge.isKnown('w_one')).toBe(true);
  });

  it('settles the picks held when the list goes away', async () => {
    const { composition, hook } = await renderOverComposition(() => useDueQuiz(), {
      knowledge: { w_one: { mark: 'unknown', step: 1, reviewDay: '2026-10-13', learned: false } },
    });
    await settled(() => undefined);
    const [question] = hook.result.current.questions;

    await settled(() => {
      if (question !== undefined) hook.result.current.answer(question, question.right);
    });
    await hook.unmount();
    await settled(() => undefined);

    expect(composition.knowledge.state.due).toEqual([]);
    expect(composition.knowledge.isKnown('w_one')).toBe(true);
  });

  it('marks the picks held as the app leaves the foreground', async () => {
    // React Native's Jest setup mocks it already, so the spy is never restored.
    const listen = jest.spyOn(AppState, 'addEventListener');
    listen.mockClear();
    const { composition, hook } = await renderOverComposition(() => useDueQuiz(), {
      knowledge: { w_one: { mark: 'unknown', step: 1, reviewDay: '2026-10-13', learned: false } },
    });
    await settled(() => undefined);
    const [question] = hook.result.current.questions;
    await settled(() => {
      if (question !== undefined) hook.result.current.answer(question, question.right);
    });

    await settled(() => {
      for (const [event, listener] of listen.mock.calls) {
        if (event === 'change') listener('inactive');
      }
    });

    expect(composition.knowledge.isKnown('w_one')).toBe(true);
  });

  it('marks a pick held through a reopen at the next settle, not under the open sheet', async () => {
    const { hook, reopen } = await renderOverComposition(
      () => useDueQuiz(),
      {
        knowledge: { w_one: { mark: 'unknown', step: 1, reviewDay: '2026-10-13', learned: false } },
      },
      { dueQuizPicks: dueQuizPicksIn(memoryStore()) },
    );
    await settled(() => undefined);
    const [question] = hook.result.current.questions;
    await settled(() => {
      if (question !== undefined) hook.result.current.answer(question, question.right);
    });

    const after = await reopen();
    await hook.rerender(undefined);
    await settled(() => undefined);
    expect(after.knowledge.state.due).toEqual(['w_one']);

    await settled(() => {
      hook.result.current.settle();
    });
    expect(after.knowledge.isKnown('w_one')).toBe(true);
  });

  it('finds the picks an earlier version of the app held', () => {
    const picks = dueQuizPicksIn({
      get: (key) => (key === 'dueQuiz.held' ? '[]' : undefined),
      set: () => undefined,
    });

    expect(picks.get()).toBe('[]');
  });

  it('draws a list opened again with the questions it asked last, from the first frame', async () => {
    const { hook, renderAgain } = await renderOverComposition(() => useDueQuiz(), {
      knowledge: { w_one: { mark: 'unknown', step: 1, reviewDay: '2026-10-13', learned: false } },
    });
    await settled(() => undefined);
    const asked = hook.result.current.questions;
    await hook.unmount();

    const frames: DueCard[] = [];
    const again = await renderAgain(() => {
      const quiz = useDueQuiz();
      frames.push(quiz.card);
      return quiz;
    });

    expect(frames[0]).toEqual({ kind: 'shown', count: 1 });
    expect(again.result.current.questions).toEqual(asked);
  });

  it('opened again while its answers are being kept, neither counts nor asks a Word answered', async () => {
    const { composition, hook, renderAgain } = await renderOverComposition(() => useDueQuiz(), {
      knowledge: {
        w_one: { mark: 'unknown', step: 1, reviewDay: '2026-10-13', learned: false },
        w_two: { mark: 'unknown', step: 1, reviewDay: '2026-10-13', learned: false },
      },
    });
    await settled(() => undefined);
    const [answered, left] = hook.result.current.questions;
    if (answered === undefined || left === undefined) throw new Error('no questions');
    // The marks are kept only once the test lets them.
    let keepNow!: () => void;
    const setAll = composition.knowledge.setAll.bind(composition.knowledge);
    jest.spyOn(composition.knowledge, 'setAll').mockImplementation(async (marks) => {
      await new Promise<void>((resolve) => (keepNow = resolve));
      return setAll(marks);
    });
    await settled(() => {
      hook.result.current.answer(answered, answered.right);
    });
    await hook.unmount();

    const frames: DueCard[] = [];
    const again = await renderAgain(() => {
      const quiz = useDueQuiz();
      frames.push(quiz.card);
      return quiz;
    });
    await settled(() => undefined);
    expect(frames[0]).toEqual({ kind: 'shown', count: 1 });
    expect(again.result.current.questions).toEqual([left]);

    await settled(() => {
      keepNow();
    });
    expect(composition.knowledge.isKnown('w_one')).toBe(true);
    expect(new Set(frames.map((card) => JSON.stringify(card))).size).toBe(1);
  });

  it('lets the Words answered go as the answers are settled, before the marks are kept', async () => {
    const { composition, hook } = await renderOverComposition(() => useDueQuiz(), {
      knowledge: {
        w_one: { mark: 'unknown', step: 1, reviewDay: '2026-10-13', learned: false },
        w_two: { mark: 'unknown', step: 1, reviewDay: '2026-10-13', learned: false },
      },
    });
    await settled(() => undefined);
    const [answered, left] = hook.result.current.questions;
    if (answered === undefined || left === undefined) throw new Error('no questions');
    let fail!: (error: Error) => void;
    jest
      .spyOn(composition.knowledge, 'setAll')
      .mockImplementationOnce(() => new Promise((_, reject) => (fail = reject)));

    await settled(() => {
      hook.result.current.answer(answered, answered.right);
      hook.result.current.settle();
    });
    expect(hook.result.current.questions).toEqual([left]);

    // A mark that could not be kept brings its Word back.
    await settled(() => {
      fail(new Error('database is locked'));
    });
    expect(hook.result.current.questions).toEqual([answered, left]);
  });
});
