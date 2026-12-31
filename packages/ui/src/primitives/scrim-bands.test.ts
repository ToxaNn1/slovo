import { expect, it } from 'vitest';

import { scrimBands } from './scrim-bands';

it('opens the scrim inside the empty room, its fades clear of the text above and below', () => {
  expect(scrimBands({ top: 300.4, bottom: 500 }, 56, Math.round)).toEqual({ out: 300, in: 444 });
});

it('keeps the scrim whole with no empty room, or one too low for both fades', () => {
  expect(scrimBands(undefined, 56, Math.round)).toBeUndefined();
  expect(scrimBands({ top: 300, bottom: 411 }, 56, Math.round)).toBeUndefined();
});
