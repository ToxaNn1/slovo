import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { readNomis, type NomisSaying } from './nomis';

const fixturesDir = fileURLToPath(new URL('../fixtures/nomis/', import.meta.url));

/** Real excerpts of `nomis1864_djvu.txt`: the opening of «Віра» and «Бог», and a stretch of «Хвалиться». */
function excerpt(file: string): string {
  return readFileSync(join(fixturesDir, file), 'utf8');
}

function byNumber(sayings: readonly NomisSaying[], number: number): NomisSaying | undefined {
  return sayings.find((saying) => saying.number === number);
}

describe('readNomis', () => {
  const opening = readNomis(excerpt('bog.txt'));

  it('reads a printed number, the section the index gives it and the text without its sources', () => {
    expect(opening[0]).toEqual({
      id: '1',
      number: 1,
      printed: true,
      section: 'Віра',
      text: 'Хто за ВІРУ умірає, той собі царство заробляє.',
    });
    expect(byNumber(opening, 2)?.text).toBe('Невірний гірш Жида, або Турка.');
    expect(byNumber(opening, 4)?.text).toBe('Яка віра, така н охвіра.');
  });

  it('counts an unnumbered saying on from the last number and moves to the next section', () => {
    expect(byNumber(opening, 5)).toMatchObject({
      id: '4+1',
      printed: false,
      section: 'Бог',
      text: 'Як Божа воля, то вириєш з моря.',
    });
    expect(byNumber(opening, 19)).toMatchObject({ printed: true, section: 'Бог' });
    expect(byNumber(opening, 22)?.text).toBe('Нема в світі над БОГА.');
    expect(byNumber(opening, 24)?.text).toBe('Без Бога ні до порога.');
  });

  it('splits a variant after a dash into a saying of its own', () => {
    expect(byNumber(opening, 25)?.text).toBe('Усі ми від Богом.');
    expect(byNumber(opening, 26)?.text).toBe('Усі під Богом ходимо.');
  });

  it('never takes a footnote of variants, a page mark or the preface for a saying', () => {
    const texts = opening.map((saying) => saying.text);
    expect(texts.some((text) => /Бр\.|Бон\.|Ст\. Зо/u.test(text))).toBe(false);
    expect(opening.every((saying) => saying.number > 0)).toBe(true);
    expect(texts).not.toContain('Віра');
  });

  it('keeps printed numbers rising and ids unique, refusing a misread number that runs backwards', () => {
    const printed = opening.filter((saying) => saying.printed).map((saying) => saying.number);
    expect(printed).toEqual([...printed].sort((a, b) => a - b));
    const ids = opening.map((saying) => saying.id);
    expect(new Set(ids).size).toBe(ids.length);
    // «10.» is a misread «30.» after 21: it is counted on from 21 instead.
    expect(opening.find((saying) => saying.text.startsWith('Як би не Бог'))).toMatchObject({
      id: '21+7',
      printed: false,
    });
  });

  const later = readNomis(excerpt('khvalytsia.txt'));

  it('joins words split at a line end and drops what stands in parentheses', () => {
    expect(later.find((saying) => saying.text.startsWith('Хвали мене'))?.text).toBe(
      'Хвали мене, губонько, бо як не похвалиш, то я ти роздеру.',
    );
    expect(later.find((saying) => saying.text.startsWith('Біга'))?.text).toBe(
      'Біга, як курка з яйцем.',
    );
  });

  it('places a section from the index even where the OCR misread its first number', () => {
    // «Упортий 2029» is a misread 2629: the section follows the one ending at 2628.
    expect(later.find((saying) => saying.number === 2580)).toMatchObject({
      printed: true,
      section: 'Хналнцця',
      text: 'Умер Хома — й добра нема.',
    });
    expect(later.find((saying) => saying.number === 2590)?.section).toBe('Хналнцця');
  });

  it('stops at the riddles, whose numbers start again', () => {
    expect(later.some((saying) => saying.text.startsWith('Стоїть дуб'))).toBe(false);
  });
});
