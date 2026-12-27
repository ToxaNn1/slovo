import { describe, expect, it, jest } from '@jest/globals';
import type { UserStateFacts } from '@slovo/core';

import { renderOverComposition, settled } from '../hook-test/test-support';
import { useDueQuiz, type DueCard } from './due-quiz';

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
    const killed = await renderOverComposition(() => useDueQuiz(), facts);
    await settled(() => undefined);
    const [question] = killed.hook.result.current.questions;
    await settled(() => {
      if (question !== undefined) killed.hook.result.current.answer(question, question.right);
    });
    expect(killed.composition.knowledge.state.due).toEqual(['w_one']);

    // The next run opens over the user state as it was before the pick was settled.
    const next = await renderOverComposition(() => useDueQuiz(), facts);
    await settled(() => undefined);

    expect(next.composition.knowledge.state.due).toEqual([]);
    expect(next.composition.knowledge.isKnown('w_one')).toBe(true);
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

  it('keeps the picks held when marking them fails, and marks them at the next settle', async () => {
    const kept = new Map<string, string>();
    const store = {
      get: (key: string) => kept.get(key),
      set: (key: string, value: string) => void kept.set(key, value),
    };
    const { composition, hook } = await renderOverComposition(() => useDueQuiz(store), {
      knowledge: { w_one: { mark: 'unknown', step: 1, reviewDay: '2026-10-13', learned: false } },
    });
    await settled(() => undefined);
    const [question] = hook.result.current.questions;
    await settled(() => {
      if (question !== undefined) hook.result.current.answer(question, question.right);
    });
    jest
      .spyOn(composition.dueQuiz, 'answerAll')
      .mockRejectedValueOnce(new Error('database is locked'));

    await settled(() => {
      hook.result.current.settle();
    });
    expect(JSON.parse(kept.get('dueQuiz.held') ?? '[]')).toHaveLength(1);
    await settled(() => {
      hook.result.current.settle();
    });

    expect(JSON.parse(kept.get('dueQuiz.held') ?? '[]')).toEqual([]);
    expect(composition.knowledge.isKnown('w_one')).toBe(true);
  });

  it('marks a Word answered again after its mark failed by the new answer', async () => {
    const { composition, hook } = await renderOverComposition(() => useDueQuiz(), {
      knowledge: { w_one: { mark: 'unknown', step: 1, reviewDay: '2026-10-13', learned: false } },
    });
    await settled(() => undefined);
    const [question] = hook.result.current.questions;
    if (question === undefined) throw new Error('no question');
    jest
      .spyOn(composition.dueQuiz, 'answerAll')
      .mockRejectedValueOnce(new Error('database is locked'));

    for (const option of [(question.right + 1) % 3, question.right]) {
      await settled(() => {
        hook.result.current.answer(question, option);
        hook.result.current.settle();
      });
    }

    expect(composition.knowledge.isKnown('w_one')).toBe(true);
  });

  it('keeps the picks still being marked in the store when the ones before them are marked', async () => {
    const kept = new Map<string, string>();
    const store = {
      get: (key: string) => kept.get(key),
      set: (key: string, value: string) => void kept.set(key, value),
    };
    const { composition, hook } = await renderOverComposition(() => useDueQuiz(store), {
      knowledge: {
        w_one: { mark: 'unknown', step: 1, reviewDay: '2026-10-13', learned: false },
        w_two: { mark: 'unknown', step: 1, reviewDay: '2026-10-13', learned: false },
      },
    });
    await settled(() => undefined);
    const [first, second] = hook.result.current.questions;
    if (first === undefined || second === undefined) throw new Error('no questions');
    // Each change is kept only once the test lets it.
    const keepNow: (() => void)[] = [];
    jest
      .spyOn(composition.dueQuiz, 'answerAll')
      .mockImplementation(() => new Promise((resolve) => keepNow.push(resolve)));

    for (const question of [first, second]) {
      await settled(() => {
        hook.result.current.answer(question, question.right);
        hook.result.current.settle();
      });
    }
    await settled(() => {
      keepNow[0]?.();
    });
    expect(JSON.parse(kept.get('dueQuiz.held') ?? '[]')).toEqual([
      { question: second, option: second.right },
    ]);

    await settled(() => {
      keepNow[1]?.();
    });
    expect(JSON.parse(kept.get('dueQuiz.held') ?? '[]')).toEqual([]);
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

  it('gives the card’s place back when the questions can’t be asked, and asks again with the next mark', async () => {
    const { composition, renderAgain } = await renderOverComposition(() => undefined, {
      knowledge: {
        w_one: { mark: 'unknown', step: 1, reviewDay: '2026-10-13', learned: false },
        w_two: { mark: 'unknown', step: 1, reviewDay: '2026-10-13', learned: false },
      },
    });
    jest
      .spyOn(composition.dueQuiz, 'questions')
      .mockRejectedValueOnce(new Error('database is locked'));

    const { result } = await renderAgain(() => useDueQuiz());
    await settled(() => undefined);
    expect(result.current.card).toEqual({ kind: 'none' });

    await settled(() => composition.knowledge.set('w_one', 'known'));
    expect(result.current.card).toEqual({ kind: 'shown', count: 1 });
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
