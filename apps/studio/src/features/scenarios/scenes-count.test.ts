import { expect, test } from 'vitest';

import { scenesCount } from './scenarios-page';

test('scenes are counted the Ukrainian way', () => {
  expect([1, 3, 5, 11, 12, 21, 22, 25].map(scenesCount)).toEqual([
    '1 сцена',
    '3 сцени',
    '5 сцен',
    '11 сцен',
    '12 сцен',
    '21 сцена',
    '22 сцени',
    '25 сцен',
  ]);
});
