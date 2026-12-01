import { describe, expect, it } from 'vitest';

import { seededRandom } from '../test-support';
import { byFit, nearlyAlike, sharedEnding } from './form-fit';

describe('sharedEnding', () => {
  it.each([
    ['laughing', 'walking', 3, 3],
    ['walked', 'talked', 3, 3],
    ['walked', 'talked', 2, 2],
    ['cats', 'dogs', 3, 1],
    ['box', 'boy', 3, 0],
    ['a', 'a', 3, 1],
    ['', 'a', 3, 0],
  ])('finds %s and %s alike in their last letters, up to %i: %i', (one, other, letters, shared) => {
    expect(sharedEnding(one, other, letters)).toBe(shared);
  });

  it('tells letters of another case apart, so the caller passes both in lower case', () => {
    expect(sharedEnding('ING', 'ing', 3)).toBe(0);
  });
});

describe('byFit', () => {
  it('puts the items of a lower tier first, each tier in a random order, and drops none', () => {
    const items = ['c2', 'a0', 'b1', 'd0', 'e2', 'f1'];
    const tierOf = (item: string) => Number(item.slice(1));
    const orders = [1, 2, 3, 4, 5].map((seed) => byFit(items, tierOf, seededRandom(seed)));

    for (const order of orders) {
      expect(order.map(tierOf)).toEqual([0, 0, 1, 1, 2, 2]);
      expect([...order].sort()).toEqual([...items].sort());
    }
    expect(new Set(orders.map((order) => order.join())).size).toBeGreaterThan(1);
  });
});

describe('nearlyAlike', () => {
  it.each([
    ['невдачею', 'невдахою', true],
    ['невдача', 'невдаха', true],
    ['презентацію', 'інформацію', false],
    ['cat', 'cats', true],
    ['cats', 'cat', true],
    ['cat', 'cat', true],
    ['cat', 'cut', true],
    ['', 'a', true],
    ['cat', 'dog', false],
    ['cat', 'acts', false],
    ['walked', 'talker', false],
    ['cat', 'cattle', false],
  ])('finds %s and %s a few letters apart at most: %s', (one, other, alike) => {
    expect(nearlyAlike(one, other)).toBe(alike);
  });
});
