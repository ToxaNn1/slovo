import { describe, expect, it } from 'vitest';

import { wordGameOptions } from '../index';
import { seededRandom, testEdition, word } from '../test-support';

const noun = (id: string, primaryDefinition: string, overrides = {}) =>
  word(id, { primaryDefinition, ...overrides });

const live = [
  noun('w_вітрило', 'Полотнище на щоглі, що ловить вітер і рухає судно вперед.'),
  noun('w_весло', 'Довга жердина з лопаттю, якою гребуть, сидячи в човні.'),
  noun('w_якір', 'Важкий гак на ланцюзі, що тримає судно на одному місці.'),
  noun('w_кермо', 'Пристрій, яким повертають судно чи машину в потрібний бік.'),
  word('w_бігти', { partOfSpeech: 'verb', primaryDefinition: 'Швидко рухатися ногами.' }),
];

describe('wordGameOptions', () => {
  it('names the three Lemmas «Вгадай слово» offers beside the Word and the three other Definitions of «Значення слова»', () => {
    const draft = noun('w_шкот', 'Снасть, якою тягнуть кут вітрила, щоб поставити його до вітру.');

    const options = wordGameOptions({
      word: draft,
      eligible: [...live, draft],
      edition: testEdition(),
      random: seededRandom(7),
    });

    expect(options.guessWord).toHaveLength(3);
    expect(options.guessWord).not.toContain('бігти');
    expect(options.guessWord).not.toContain('шкот');
    expect(options.wordMeaning).toHaveLength(3);
    expect(options.wordMeaning).not.toContain(draft.primaryDefinition);
    expect(options.wordMeaning).not.toContain('Швидко рухатися ногами.');
  });

  it('never offers a synonym of the Word, whose Lemma would be right too', () => {
    const draft = noun('w_парус', 'Полотнище на щоглі, яке напинає вітер.', {
      synonyms: ['вітрило'],
    });

    const options = wordGameOptions({
      word: draft,
      eligible: [...live, draft],
      edition: testEdition(),
      random: seededRandom(7),
    });

    expect(options.guessWord).not.toContain('вітрило');
  });

  it('gives fewer Lemmas and no Word Meaning when too few Words of its part of speech are eligible', () => {
    const draft = word('w_пливти', {
      partOfSpeech: 'verb',
      primaryDefinition: 'Рухатися по воді чи у воді.',
    });

    const options = wordGameOptions({
      word: draft,
      eligible: [...live, draft],
      edition: testEdition(),
      random: seededRandom(7),
    });

    expect(options.guessWord).toEqual(['бігти']);
    expect(options.wordMeaning).toBeUndefined();
  });
});
