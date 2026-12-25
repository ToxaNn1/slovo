import { describe, expect, it } from 'vitest';

import type { Word } from '@slovo/contracts';

import type { AskableEntry } from '../entries/entries';
import { seededRandom, testComparison, testEdition, word } from '../test-support';
import { WORD_MEANING_ID } from './word-meaning';
import { wordDefinitionMode } from './word-definition-mode';

const meaning = (lemma: string, primaryDefinition: string, overrides: Partial<Word> = {}) =>
  word(`w_${lemma}`, { lemma, primaryDefinition, ...overrides });

const fillers = [
  meaning('вирій', 'Теплі краї, куди відлітають птахи.'),
  meaning('оброк', 'Плата панові продуктами чи грошима.'),
  meaning('ослін', 'Довга лава без спинки.'),
  meaning('бекеш', 'Довгий теплий верхній одяг.'),
  meaning('жупан', 'Старовинний верхній чоловічий одяг.'),
];

function roundOf(answer: AskableEntry, others: readonly AskableEntry[] = fillers) {
  return wordDefinitionMode.buildRound({
    answer,
    eligible: [answer, ...others],
    next: [],
    weakNext: new Set(),
    upTo: 1,
    round: 1,
    random: seededRandom(5),
    edition: testEdition(),
    comparison: testComparison,
  });
}

describe('«Значення слова», the Lemma → Definition mode', () => {
  it('is its own mode of the meaning group, apart from the Word Meaning question', () => {
    expect(wordDefinitionMode.id).toBe('word-definition');
    expect(wordDefinitionMode.id).not.toBe(WORD_MEANING_ID);
    expect(wordDefinitionMode.group).toBe('meaning');
    expect(wordDefinitionMode.lives).toBeUndefined();
    expect(wordDefinitionMode.roundLimit).toBeUndefined();
    expect(
      wordDefinitionMode.isOn(
        testEdition({ isFeatureEnabled: (feature) => feature !== 'gameWordDefinition' }),
      ),
    ).toBe(false);
  });

  it('asks the Lemma by its meaning, its Short Definition right among four Definitions', () => {
    const answer = meaning('кабиця', 'Відкрите вогнище для приготування їжі надворі.', {
      shortDefinition: 'Вогнище надворі.',
    });
    const round = roundOf(answer);
    if (round?.form !== 'pick') throw new Error('No pick Round');

    expect(round.prompt).toBe('кабиця');
    expect(round.labelKind).toBe('meaning');
    expect(round.options).toHaveLength(4);
    expect(round.options[round.correct]?.text).toBe('Вогнище надворі.');
    expect(round.keys[round.correct]).toBe(answer.id);
  });

  it('never asks a Word whose Definition holds its root, nor one of a closed class', () => {
    expect(roundOf(meaning('кобзар', 'Той, хто грає на кобзі.'))).toBeUndefined();
    expect(
      wordDefinitionMode.asks?.(
        meaning('дастьбі', 'Вигук побажання.', { partOfSpeech: 'interjection' }),
        testEdition(),
      ),
    ).toBe(false);
  });
});
