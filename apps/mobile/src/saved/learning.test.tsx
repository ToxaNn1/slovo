import { describe, expect, it } from '@jest/globals';

import { renderOverComposition, settled } from '../hook-test/test-support';
import { useLearningCount, useLearningList } from './learning';

describe('the learning list hook', () => {
  it('takes in an Entry the reader marks unknown', async () => {
    const { composition, hook } = await renderOverComposition(() => useLearningList());
    expect(hook.result.current).toEqual([]);

    await settled(() => composition.knowledge.set('w_one', 'unknown'));

    expect(hook.result.current.map((item) => item.kind === 'entry' && item.entry.entryId)).toEqual([
      'w_one',
    ]);
  });

  it('takes in an Own Word and counts it, and lets it go once deleted', async () => {
    const { composition, hook } = await renderOverComposition(() => ({
      list: useLearningList(),
      count: useLearningCount(),
    }));

    await settled(() =>
      composition.ownWords.add({ text: 'тремпель', meaning: 'Вішак.', partOfSpeech: 'noun' }),
    );

    const [word] = composition.ownWords.list;
    expect(hook.result.current).toMatchObject({ list: [{ kind: 'ownWord', word }], count: 1 });

    await settled(() => composition.ownWords.delete(word?.ownWordId ?? ''));
    expect(hook.result.current).toEqual({ list: [], count: 0 });
  });
});
