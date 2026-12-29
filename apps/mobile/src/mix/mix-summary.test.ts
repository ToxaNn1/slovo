import type { Category } from '@slovo/contracts';
import { openComposition, systemRandom, type Composition, type Edition } from '@slovo/core';
import { createMemoryContentPort, seedUserState } from '@slovo/core/testing';
import { describe, expect, it } from 'vitest';

import { mixSummary } from './mix-summary';
import { wordIn } from './test-support';
import { count, strings, ukrainian } from '../test-support';

/** The Language Pack's ten Categories, in its order. */
const categories = Array.from({ length: 10 }, (_, index): Category => ({
  id: `category-${String(index)}`,
  displayName: `Категорія ${String(index)}`,
  description: `Опис ${String(index)}.`,
  tone: index === 9 ? 'quiet' : 'loud',
}));

async function open(edition: Edition): Promise<Composition> {
  return openComposition({
    content: createMemoryContentPort({
      categories,
      words: categories.map(({ id }) => wordIn(id)),
    }),
    edition,
    userState: await seedUserState(),
    clock: { now: () => new Date('2026-10-13T09:00:00Z'), timeZone: () => 'Europe/Kyiv' },
    random: systemRandom,
  });
}

describe('the «Мій Мікс» row of Settings', () => {
  it('says «Усі» while every Category is in the Mix, and Corrections do not change it', async () => {
    const { mix } = await open(ukrainian);

    expect(mixSummary({ mix: mix.state, strings: strings.mix, count })).toBe('Усі');
    await mix.setKind('correction', false);
    expect(mixSummary({ mix: mix.state, strings: strings.mix, count })).toBe('Усі');
  });

  it('counts the Categories in the Mix in the Edition’s plural forms', async () => {
    const { mix } = await open(ukrainian);
    const said: string[] = [];

    for (const { id } of categories.slice(1)) {
      await mix.takeOut(id);
      said.push(mixSummary({ mix: mix.state, strings: strings.mix, count }));
    }

    expect(said).toEqual([
      '9 категорій',
      '8 категорій',
      '7 категорій',
      '6 категорій',
      '5 категорій',
      '4 категорії',
      '3 категорії',
      '2 категорії',
      '1 категорія',
    ]);
  });
});
