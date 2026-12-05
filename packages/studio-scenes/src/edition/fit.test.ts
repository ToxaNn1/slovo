import { describe, expect, it } from 'vitest';

import { fitRich, fitText, textWidth } from './fit';

describe('fitting text into a box', () => {
  it('takes the largest size when the text fits', () => {
    const fit = fitText('ЛАБАРДАН', { face: 'word', max: 120, min: 40, width: 1100, maxLines: 2 });
    expect(fit.size).toBe(120);
    expect(fit.lines).toEqual(['ЛАБАРДАН']);
  });

  it('wraps and shrinks a long text until every line fits the width and the lines fit the height', () => {
    const text = 'Коли гість приходить без запрошення і з порожніми руками до самого вечора';
    const fit = fitText(text, {
      face: 'ui',
      max: 120,
      min: 30,
      width: 800,
      maxLines: 4,
      height: 400,
      lineHeight: 1.3,
    });
    expect(fit.size).toBeLessThan(120);
    expect(fit.lines.length).toBeLessThanOrEqual(4);
    expect(fit.height).toBeLessThanOrEqual(400);
    for (const line of fit.lines) expect(textWidth(line, 'ui', fit.size)).toBeLessThanOrEqual(800);
    expect(fit.lines.join(' ')).toBe(text);
  });

  it('never cuts a word too long for the width: it breaks it and keeps every letter', () => {
    const word = 'ВЕЛИКОНОСИЙДОВГОШИЙПРЕДОВГИЙ';
    const fit = fitText(word, { face: 'word', max: 200, min: 60, width: 500, maxLines: 1 });
    expect(fit.lines.join('')).toBe(word);
    for (const line of fit.lines)
      expect(textWidth(line, 'word', fit.size)).toBeLessThanOrEqual(500);
  });

  it('shrinks a word before it breaks it', () => {
    const fit = fitText('ЛАБАРДАН', { face: 'word', max: 200, min: 40, width: 900, maxLines: 2 });
    expect(fit.lines).toEqual(['ЛАБАРДАН']);
    expect(textWidth('ЛАБАРДАН', 'word', fit.size)).toBeLessThanOrEqual(900);
  });

  it('goes below the smallest size rather than leave the height', () => {
    const text = Array.from({ length: 40 }, () => 'слово').join(' ');
    const fit = fitText(text, {
      face: 'ui',
      max: 60,
      min: 40,
      width: 600,
      maxLines: 3,
      height: 200,
    });
    expect(fit.size).toBeLessThan(40);
    expect(fit.height).toBeLessThanOrEqual(200);
  });

  it('keeps the line breaks of the text', () => {
    expect(
      fitText('раз\nдва', { face: 'ui', max: 50, min: 20, width: 900, maxLines: 4 }).lines,
    ).toEqual(['раз', 'два']);
  });

  it('measures the heavy word face wider than the ui face', () => {
    expect(textWidth('слово', 'word', 100)).toBeGreaterThan(textWidth('слово', 'ui', 100));
    expect(textWidth('слово', 'ui', 200)).toBeCloseTo(textWidth('слово', 'ui', 100) * 2);
  });
});

describe('fitting a quote with [highlighted] words and a ___ blank', () => {
  it('marks the highlighted words and the blank, and keeps every line in the width', () => {
    const fit = fitRich('Він сказав [дуже гарне] ___ слово при всіх гостях', {
      max: 66,
      min: 30,
      width: 700,
      maxLines: 9,
      height: 900,
    });
    const tokens = fit.lines.flat();
    expect(tokens.filter((t) => t.highlight).map((t) => t.text)).toEqual(['дуже', 'гарне']);
    expect(tokens.filter((t) => t.blank)).toHaveLength(1);
    for (const line of fit.lines) {
      const last = line.at(-1);
      expect(last && last.x + last.width).toBeLessThanOrEqual(700);
    }
  });
});
