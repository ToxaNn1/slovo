import { readFileSync } from 'node:fs';

import { inEffectWithoutRules, loadShippedEdition } from '@slovo/core';
import { describe, expect, it } from 'vitest';

import { gameReport } from './games';

const word = (id: string, lemma: string, primaryDefinition: string, more = {}) => ({
  id,
  lemma,
  stress: [0],
  partOfSpeech: 'noun',
  gender: 'masculine',
  primaryDefinition,
  categoryId: 'everyday',
  rarity: 3,
  sources: [{ title: 'Власна лексикографічна редакція' }],
  ...more,
});
const LIVE = [
  word('w_000001', 'якір', 'Важкий гак на ланцюзі, що тримає судно на одному місці.'),
  word('w_000002', 'щогла', 'Високий стовп на судні, на якому тримаються вітрила.'),
  word('w_000003', 'штурвал', 'Колесо з руків’ями, яким повертають кермо судна.'),
  word('w_000004', 'трюм', 'Нижнє приміщення судна, де возять вантаж.'),
];
const EDITION = inEffectWithoutRules(
  loadShippedEdition(
    JSON.parse(readFileSync(new URL('../../../editions/uk/edition.json', import.meta.url), 'utf8')),
  ),
);
const draft = (file: string, fields: Record<string, unknown>) => ({ file, draft: fields });

describe('the game report of Word drafts', () => {
  it('names each draft with its form and the options «Вгадай слово» and «Значення слова» give it, by Lemma', () => {
    const lines = gameReport({
      drafts: [
        draft('b.json', word('w_b00002', 'шкот', 'Снасть, якою тягнуть кут вітрила до вітру.')),
        draft('a.json', word('w_b00001', 'бакен', 'Плавучий знак на воді, що показує фарватер.')),
      ],
      live: LIVE,
      edition: EDITION,
    });

    const text = lines.join('\n');
    expect(lines[0]).toBe('бакен [noun/masculine] w_b00001');
    expect(text).toMatch(/^ {2}слово: \S+ · \S+ · \S+$/m);
    expect(text).toMatch(/^ {2}значення: .+ \| .+ \| .+$/m);
    expect(text.indexOf('шкот [noun/masculine]')).toBeGreaterThan(text.indexOf('бакен'));
  });

  it('says a draft that is no Word and goes on with the rest', () => {
    const lines = gameReport({
      drafts: [
        draft('bad.json', { id: 'w_b00003', lemma: 'шкот' }),
        draft('a.json', word('w_b00001', 'бакен', 'Плавучий знак на воді, що показує фарватер.')),
      ],
      live: LIVE,
      edition: EDITION,
    });

    expect(lines[0]).toMatch(/^bad\.json: not a Word: /);
    expect(lines).toContain('бакен [noun/masculine] w_b00001');
  });

  it('marks a draft no game can ask with options', () => {
    const lines = gameReport({
      drafts: [
        draft(
          'a.json',
          word('w_b00004', 'пливти', 'Рухатися по воді.', {
            partOfSpeech: 'verb',
            gender: undefined,
            aspect: 'imperfective',
          }),
        ),
      ],
      live: LIVE,
      edition: EDITION,
    });

    expect(lines).toEqual([
      'пливти [verb/imperfective] w_b00004',
      '  слово: НЕМАЄ',
      '  значення: НЕ ПИТАЄТЬСЯ',
    ]);
  });
});
