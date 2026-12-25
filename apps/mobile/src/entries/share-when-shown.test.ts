import { describe, expect, it } from 'vitest';

import { forgetShareWhenShown, shareWhenShown, takeShareWhenShown } from './share-when-shown';

describe("the widget's ask to share an Entry as its card shows", () => {
  it('is taken by the first card of that Entry alone', () => {
    shareWhenShown('w_1');

    expect(takeShareWhenShown('w_2')).toBe(false);
    expect(takeShareWhenShown('w_1')).toBe(true);
    expect(takeShareWhenShown('w_1')).toBe(false);
  });

  it('is dropped when its screen goes before a card took it, and replaced by the next ask', () => {
    shareWhenShown('w_1');
    forgetShareWhenShown('w_1');
    expect(takeShareWhenShown('w_1')).toBe(false);

    shareWhenShown('w_1');
    shareWhenShown('w_2');
    forgetShareWhenShown('w_1');
    expect(takeShareWhenShown('w_1')).toBe(false);
    expect(takeShareWhenShown('w_2')).toBe(true);
  });
});
