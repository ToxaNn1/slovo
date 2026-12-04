import type { PostWordTexts, WordPostCarousel } from '@slovo/contracts/studio';

/** One slide of the carousel, as `WordPost` draws it. */
export type WordPostProps =
  | { slide: 'cover'; title: string }
  | {
      slide: 'word';
      entry: PostWordTexts;
      /** The band text, e.g. «РІДКІСТЬ 1 · 1 / 10». */
      band: string;
      /** The longest word of the carousel: every slide takes its size, so the word never jumps. */
      fitTo?: string;
    }
  | { slide: 'end'; slogan: string; date: string };

const letters = (text: string) => Array.from(text).length;

/**
 * The slides of a carousel in order: the cover, a slide per Word under its own
 * band, each at the size of the longest Word, and the end slide.
 */
export function postSlides(carousel: WordPostCarousel): WordPostProps[] {
  const { words } = carousel;
  const fitTo = words.reduce(
    (longest, { word }) => (letters(word) > letters(longest) ? word : longest),
    '',
  );
  return [
    { slide: 'cover', title: carousel.cover },
    ...words.map(({ band, ...entry }): WordPostProps => ({ slide: 'word', entry, band, fitTo })),
    { slide: 'end', slogan: carousel.slogan, date: carousel.date },
  ];
}
