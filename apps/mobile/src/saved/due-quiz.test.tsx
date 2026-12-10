import { describe, expect, it } from '@jest/globals';

import { renderOverComposition, settled } from '../hook-test/test-support';
import { useDueQuiz } from './due-quiz';

describe('the Due Quiz hook', () => {
  it('asks nothing while nothing is due', async () => {
    const { composition, hook } = await renderOverComposition(() => useDueQuiz());

    await settled(() => composition.knowledge.set('w_one', 'unknown'));

    expect(hook.result.current.questions).toEqual([]);
  });

  it('asks a Word due today and lets it go once the answer is settled', async () => {
    const { composition, hook } = await renderOverComposition(() => useDueQuiz(), {
      knowledge: { w_one: { mark: 'unknown', step: 1, reviewDay: '2026-10-13', learned: false } },
    });
    await settled(() => undefined);

    const [question] = hook.result.current.questions;
    expect(hook.result.current.questions).toHaveLength(1);
    expect(question?.lemma).toBe('one');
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
});
