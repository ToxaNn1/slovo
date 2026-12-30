import { describe, expect, it } from 'vitest';

import { createCardAsk } from './card-ask';

describe("the widget's ask to the card of an Entry", () => {
  it('is taken by the first card of that Entry alone', () => {
    const { ask, take } = createCardAsk();
    ask('w_1');

    expect(take('w_2')).toBe(false);
    expect(take('w_1')).toBe(true);
    expect(take('w_1')).toBe(false);
  });

  it('is dropped when its screen goes before a card took it', () => {
    const { ask, take } = createCardAsk();
    const drop = ask('w_1');
    drop();

    expect(take('w_1')).toBe(false);
  });

  it.each(['w_1', 'w_2'])(
    'outlives the screen of the ask before it, which was for w_1, when it is for %s',
    (next) => {
      const { ask, take } = createCardAsk();
      const dropFirst = ask('w_1');
      ask(next);
      dropFirst();

      expect(take(next)).toBe(true);
    },
  );
});
