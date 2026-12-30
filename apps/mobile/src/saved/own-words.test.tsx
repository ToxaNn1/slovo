import { describe, expect, it } from '@jest/globals';
import { waitFor } from '@testing-library/react-native';

import { renderOverComposition, settled } from '../hook-test/test-support';
import { useOwnWordList, useOwnWordScreen } from './own-words';

describe('the screen of an Own Word', () => {
  it('goes from the word straight to its undo, never saying the word is gone', async () => {
    const states: string[] = [];
    const { composition, hook } = await renderOverComposition(() => {
      const model = useOwnWordScreen(useOwnWordList()[0]?.ownWordId ?? shownId);
      states.push(model.state);
      return model;
    });
    let shownId = 'own-none';
    await settled(async () => {
      const added = await composition.ownWords.add({
        text: 'накастлик',
        meaning: 'Тумбочка.',
        partOfSpeech: 'noun',
      });
      if (added.ok) shownId = added.word.ownWordId;
    });
    states.length = 0;

    await settled(() => {
      if (hook.result.current.state === 'word') hook.result.current.remove();
    });

    expect(hook.result.current.state).toBe('deleted');
    expect(states).not.toContain('gone');

    await settled(() => {
      if (hook.result.current.state === 'deleted') hook.result.current.undo();
    });
    await waitFor(() => {
      expect(hook.result.current).toMatchObject({ state: 'word', word: { text: 'накастлик' } });
    });
  });
});
