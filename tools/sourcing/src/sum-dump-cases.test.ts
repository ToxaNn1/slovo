import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it, onTestFinished } from 'vitest';

import {
  parseSumDumpArticles,
  SUM_11_SOURCE,
  sumArticleIndex,
  sumCrossReference,
} from './sum-dump';

/** The index of a tab file with the given text, written to a fresh folder. */
function indexOf(text: string | Buffer) {
  const folder = mkdtempSync(join(tmpdir(), 'slovo-sum-dump-'));
  onTestFinished(() => {
    rmSync(folder, { recursive: true, force: true });
  });
  const path = join(folder, 'sum.txt');
  writeFileSync(path, text);
  return sumArticleIndex(path);
}

const HEAD = (headword: string, grammar = ', и, ж.') =>
  `<div style="margin-left:1em"><font color="maroon"><b>${headword}</b></font>${grammar}`;
const EXAMPLE = (inner: string) => `<div style="margin-left:3em">${inner}</div>`;
const SENSE = (inner: string) => `<div style="margin-left:1em">${inner}</div>`;

describe('sumArticleIndex on the edges of the tab file', () => {
  it('reads a file whose first line is empty and whose last line has no newline', () => {
    const article = indexOf('\nмжичка\tдрібний дощ\nабажур\tдашок');
    expect(article('мжичка')).toBe('дрібний дощ');
    expect(article('абажур')).toBe('дашок');
  });

  it('keys a line by each of its headwords, but no empty one, no prefix, no tabless line', () => {
    const article = indexOf(
      'мжичка|мряка||авіа…\tдощ\nбез табуляції\n\tбез ключа\n#мжичка\tмета\n',
    );
    expect(article('мжичка')).toBe('дощ');
    expect(article('мряка')).toBe('дощ');
    expect(article('авіа…')).toBeUndefined();
    expect(article('авіа')).toBeUndefined();
    expect(article('без табуляції')).toBeUndefined();
    expect(article('')).toBeUndefined();
  });

  it('gives a line once for a key it holds twice, and every line of a key, in order', () => {
    const article = indexOf('коса|Коса\tволосся\nкоса\tзнаряддя\n');
    expect(article('коса')).toBe('волосся\\nзнаряддя');
  });

  it('finds the lines on both sides of the boundary of a read', () => {
    const filler = 'x'.repeat(40);
    const lines: string[] = [];
    let bytes = 0;
    for (let at = 0; bytes < 8 * 1024 * 1024 - 100; at += 1) {
      const line = `слово${String(at)}\t${filler}`;
      lines.push(line);
      bytes += Buffer.byteLength(line) + 1;
    }
    lines.push(`мжичка\t${'дрібний дощ '.repeat(10)}`, 'абажур\tдашок', '');
    const article = indexOf(lines.join('\n'));
    expect(article('слово0')).toBe(filler);
    expect(article('мжичка')).toBe('дрібний дощ '.repeat(10));
    expect(article('абажур')).toBe('дашок');
  });
});

describe('parseSumDumpArticles on the edges of an article', () => {
  it('reads only the div paragraphs, and no stray text between them', () => {
    const html = `стор. 5<p><font color="maroon"><b>ВІЗ</b></font>, во́за, ч. Віз.</p>${HEAD('ВІЗ', ', во́за, ч. Повозка.')}</div>`;
    expect(parseSumDumpArticles(html, 'віз')).toStrictEqual([
      {
        headword: 'віз',
        labels: ['чоловічий рід'],
        definitions: [{ text: 'Повозка.', labels: [] }],
        examples: [],
        unmarkedExamples: false,
        source: SUM_11_SOURCE,
      },
    ]);
  });

  it('reads an italic «див.» after the grammar zone as the Definition, with no labels', () => {
    const html = `${HEAD('ВГАВА́ТИ', ', а́ю, а́єш, недок., <i>див.</i> уга́в.')}</div>`;
    expect(parseSumDumpArticles(html, 'вгавати')).toMatchObject([
      { labels: ['недоконаний вид'], definitions: [{ text: 'див. уга́в.', labels: [] }] },
    ]);
    expect(parseSumDumpArticles(html, 'вгавати')[0]?.definitions).toStrictEqual([
      { text: 'див. уга́в.', labels: [] },
    ]);
  });

  it('reads labels only from italics and the grammar zone, not from the Definition', () => {
    const upright = `${HEAD('ГАРБА́', ', и, <span>и</span> ж. Віз, як кажуть у діал. мові.')}</div>`;
    expect(parseSumDumpArticles(upright, 'гарба')[0]).toMatchObject({
      labels: ['жіночий рід'],
      definitions: [{ text: 'Віз, як кажуть у діал. мові.', labels: [] }],
    });
    const atOnce = `${HEAD('ГАРБА́', ', и, <i>ж.</i>Віз у діал. мові.')}</div>`;
    expect(parseSumDumpArticles(atOnce, 'гарба')[0]).toMatchObject({
      labels: ['жіночий рід'],
      definitions: [{ text: 'Віз у діал. мові.', labels: [] }],
    });
    const beforeItalics = `${HEAD('КОСА́', ', и́, ж.<i>діал.</i> Знаряддя.')}</div>`;
    expect(parseSumDumpArticles(beforeItalics, 'коса')[0]?.labels).toEqual([
      'жіночий рід',
      'діалектне',
    ]);
  });

  it('reads italic labels written tight, split off, or with a dot inside', () => {
    const html = `${HEAD('БАМБУ́ЛА', ', и, <i>ч.,зневажл.</i> <i>рел.-церк.</i><i>ж</i><i>.</i> <i>с., </i>Бевзь.')}</div>`;
    expect(parseSumDumpArticles(html, 'бамбула')[0]?.labels).toEqual([
      'чоловічий рід',
      'зневажливе',
      'релігійно-церковне слово (вислів)',
      'жіночий рід',
      'середній рід',
    ]);
  });

  it('reads a sense after its number, with its italic labels and its own italics kept', () => {
    const html = [
      `${HEAD('ЖУПА́Н')}</div>`,
      SENSE('1. <i>заст.</i> Віз <i>(у Криму)</i> на колесах.'),
      SENSE('2. <b>Ві́з</b> на колесах.'),
      SENSE(' <i>перен.</i> Перекладач.'),
      SENSE('<font color="blue">Віз</font> на колесах.'),
      SENSE('.'),
    ].join('');
    expect(parseSumDumpArticles(html, 'жупан')[0]?.definitions).toStrictEqual([
      { text: 'Віз (у Криму) на колесах.', labels: ['застаріле'] },
      { text: 'Ві́з на колесах.', labels: [] },
      { text: 'Перекладач.', labels: ['переносне значення'] },
      { text: 'Віз на колесах.', labels: [] },
    ]);
  });

  it('skips a set phrase or a term opened by its mark or by bold text after a space', () => {
    const html = [
      `${HEAD('КОСА́', ', и́, ж. Заплетене волосся.')}</div>`,
      SENSE('◊ Як сніг на голову — несподівано.'),
      EXAMPLE('Камінь упав <font color="dodgerblue">(Нечуй-Левицький)</font>.'),
      SENSE(' <b>Коса на камінь</b> — уперлися.'),
      SENSE('∆ Термін — ніж косарки.'),
    ].join('');
    const [kosa] = parseSumDumpArticles(html, 'коса');
    expect(kosa?.definitions).toEqual([{ text: 'Заплетене волосся.', labels: [] }]);
    expect(kosa?.examples).toEqual([]);
  });

  it('reads an Example with no citation, a marker, brackets inside the citation, or none at all', () => {
    const html = [
      `${HEAD('ГАРБА́', ', и, ж. Віз.')}</div>`,
      EXAMPLE('<i>Гарби скрипіли. Віз їхав.</i>'),
      EXAMPLE('<i>Гарба їде</i>'),
      EXAMPLE(
        '* Образно. <i>Гарба літ.</i> <font color="dodgerblue">(Н.-Лев. (Укр. літ.), 1956)</font>',
      ),
      EXAMPLE('<i>Їхала гарба.</i> <font color="dodgerblue">(Гончар)</font>'),
      EXAMPLE('<font color="dodgerblue">(Гончар, Новели)</font>'),
    ].join('');
    expect(parseSumDumpArticles(html, 'гарба')[0]?.examples).toStrictEqual([
      { text: 'Гарби скрипіли. Віз їхав' },
      { text: 'Гарба їде' },
      { text: 'Гарба літ.', citation: 'Н.-Лев. (Укр. літ.), 1956' },
      { text: 'Їхала гарба.', citation: 'Гончар' },
    ]);
  });
});

describe('sumCrossReference on the edges', () => {
  const dump =
    (html: string): ((lemma: string) => string | undefined) =>
    () =>
      html;

  it('gives nothing when one homonym points at another word and one explains itself', () => {
    const html = `${HEAD('БЕВЗЬ¹', ', я, ч. Те саме, що бе́взень.')}</div>${HEAD('БЕВЗЬ²', ', я, ч. Дурень.')}</div>`;
    expect(sumCrossReference(dump(html), 'бевзь')).toBeUndefined();
  });

  it('gives nothing for an article with no Definition', () => {
    expect(sumCrossReference(dump(`${HEAD('БЕВЗЬ', ', я, ч.')}</div>`), 'бевзь')).toBeUndefined();
  });
});
