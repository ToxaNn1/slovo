import type { WordPostCarousel } from '@slovo/contracts/studio';
import { expect, test } from 'vitest';

import { postSlides } from './post-slides';

const texts = (text: string) => ({
  word: text,
  stress: 0,
  pos: 'іменник',
  meaning: 'Значення.',
  example: '',
  author: '',
});
const word = (text: string, band: string) => ({ ...texts(text), band });

const carousel: WordPostCarousel = {
  cover: 'Слова, яких тобі бракувало.',
  words: [
    word('нехлюй', 'РІДКІСТЬ 4 · 1 / 3'),
    word('пустослівʼя', 'Мій власний'),
    word('парсуна', 'РІДКІСТЬ 5 · 3 / 3'),
  ],
  slogan: 'Тримай слово.',
  date: '15.12.2026',
};

test('a carousel is its cover, a slide per Word under its own band at the longest Word’s size, and its end', () => {
  expect(postSlides(carousel)).toEqual([
    { slide: 'cover', title: 'Слова, яких тобі бракувало.' },
    { slide: 'word', entry: texts('нехлюй'), band: 'РІДКІСТЬ 4 · 1 / 3', fitTo: 'пустослівʼя' },
    { slide: 'word', entry: texts('пустослівʼя'), band: 'Мій власний', fitTo: 'пустослівʼя' },
    { slide: 'word', entry: texts('парсуна'), band: 'РІДКІСТЬ 5 · 3 / 3', fitTo: 'пустослівʼя' },
    { slide: 'end', slogan: 'Тримай слово.', date: '15.12.2026' },
  ]);
});
