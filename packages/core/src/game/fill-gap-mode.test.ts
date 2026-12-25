import { describe, expect, it } from 'vitest';

import type { Word } from '@slovo/contracts';

import type { AskableEntry } from '../entries/entries';
import { seededRandom, testComparison, testEdition, word } from '../test-support';
import type { RoundContent } from './game-mode';
import { fillGapMode } from './fill-gap-mode';

type Pick = Extract<RoundContent, { readonly form: 'pick' }>;

const noun = (lemma: string, overrides: Partial<Word> = {}) =>
  word(`w_${lemma}`, { lemma, primaryDefinition: `Річ під назвою ${lemma}.`, ...overrides });

const fillers = ['вирій', 'оброк', 'ослін', 'бекеш', 'жупан'].map((lemma) => noun(lemma));

const kabytsia = noun('кабиця', {
  primaryDefinition: 'Відкрите вогнище для приготування їжі надворі.',
  shortDefinition: 'Вогнище надворі.',
  examples: [{ text: 'Мати розпалила кабицю.' }, { text: 'Біля хати стояла кабиця.' }],
});

function roundOf(
  answer: AskableEntry,
  round: number,
  others: readonly AskableEntry[] = fillers,
): Pick | undefined {
  const built = fillGapMode.buildRound({
    answer,
    eligible: [answer, ...others],
    next: [],
    weakNext: new Set(),
    upTo: 1,
    round,
    random: seededRandom(3),
    edition: testEdition(),
    comparison: testComparison,
  });
  if (built !== undefined && built.form !== 'pick') throw new Error('Not a pick');
  return built;
}

describe('«Встав слово», the Example with a gap → Word mode', () => {
  it('is its own mode of the meaning group, on by its own Feature Switch, with 15 Rounds and 3 Lives', () => {
    expect(fillGapMode.id).toBe('fill-gap');
    expect(fillGapMode.group).toBe('meaning');
    expect(fillGapMode.lives).toBeUndefined();
    expect(fillGapMode.roundLimit).toBeUndefined();
    expect(
      fillGapMode.isOn(testEdition({ isFeatureEnabled: (feature) => feature !== 'gameFillGap' })),
    ).toBe(false);
  });

  it.each([1, 5, 11, 15])(
    'asks at Round %i the Example with a gap at the Lemma, the Short Definition under it',
    (round) => {
      const built = roundOf(kabytsia, round);
      if (built === undefined) throw new Error('No Round');

      expect(built.prompt).toBe('Біля хати стояла …');
      expect(built.gap).toEqual({ start: 17, end: 18 });
      expect(built.labelKind).toBe('gap');
      expect(built.definition).toBe('Вогнище надворі.');
      expect(built.options).toHaveLength(4);
      expect(built.keys[built.correct]).toBe(kabytsia.id);
    },
  );

  it('shows the primary Definition under the sentence when the Word has no Short Definition', () => {
    const answer = noun('лутка', {
      primaryDefinition: 'Брус віконної рами.',
      examples: [{ text: 'Лутка вже потріскалась.' }],
    });

    expect(roundOf(answer, 1)?.definition).toBe('Брус віконної рами.');
  });

  it('never asks a Word with no Example that holds its Lemma', () => {
    const answer = noun('кабиця', { examples: [{ text: 'Мати розпалила кабицю.' }] });

    expect(fillGapMode.asks?.(noun('кабиця'), testEdition())).toBe(false);
    expect(roundOf(answer, 1)).toBeUndefined();
  });

  it('never asks a Word whose shown Definition holds its Lemma or its root', () => {
    const answer = noun('кобзар', {
      primaryDefinition: 'Той, хто грає на кобзі.',
      examples: [{ text: 'Прийшов кобзар.' }],
    });

    expect(roundOf(answer, 1)).toBeUndefined();
  });
});
