import { describe, expect, it } from 'vitest';

import {
  postBand,
  PostPickSchema,
  postSlideCount,
  PostWordDraftSchema,
  PostWordSchema,
  WordPostCarouselSchema,
} from './studio-index';

const word = {
  word: 'нехлюй',
  stress: 4,
  pos: 'іменник, чоловічий рід',
  meaning: 'Незібрана, недбала у своїх справах людина.',
  example: '«А ти, Підгайко? Ти ледар, нехлюй і сачок».',
  author: 'Всеволод Нестайко',
  band: 'РІДКІСТЬ 4 · 1 / 3',
};

describe('the «Пост» carousel', () => {
  it('takes a Word slide whose Stress falls on one of its letters', () => {
    expect(PostWordSchema.parse(word)).toEqual(word);
    expect(PostWordSchema.safeParse({ ...word, stress: 6 }).success).toBe(false);
    // The apostrophe is one letter: «пустослівʼя» has 11.
    expect(PostWordSchema.safeParse({ ...word, word: 'пустослівʼя', stress: 10 }).success).toBe(
      true,
    );
  });

  it('takes one to ten Words and counts the cover and the end as slides', () => {
    const carousel = { cover: 'Слова', words: [word], slogan: 'Тримай слово.', date: '15.12' };
    expect(postSlideCount(WordPostCarouselSchema.parse(carousel))).toBe(3);
    expect(WordPostCarouselSchema.safeParse({ ...carousel, words: [] }).success).toBe(false);
    expect(
      WordPostCarouselSchema.safeParse({ ...carousel, words: Array(10).fill(word) }).success,
    ).toBe(true);
    expect(
      WordPostCarouselSchema.safeParse({ ...carousel, words: Array(11).fill(word) }).success,
    ).toBe(false);
  });

  it('starts a band from the Rarity and the place, and takes none empty', () => {
    expect(postBand(1, 0, 10)).toBe('РІДКІСТЬ 1 · 1 / 10');
    expect(PostWordSchema.safeParse({ ...word, band: ' ' }).success).toBe(false);
  });

  it('drafts a Word without its band and checks its Stress', () => {
    const { band: _band, ...texts } = word;
    const draft = { wordId: 'w1', rarity: 4, word: texts };
    expect(PostWordDraftSchema.parse(draft)).toEqual(draft);
    expect(PostWordDraftSchema.safeParse({ ...draft, word: word }).success).toBe(false);
    expect(PostWordDraftSchema.safeParse({ ...draft, word: { ...texts, stress: 6 } }).success).toBe(
      false,
    );
    expect(PostPickSchema.safeParse({ cover: 'Тварини', words: [draft] }).success).toBe(true);
  });
});
