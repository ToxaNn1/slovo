import { describe, expect, it } from 'vitest';

import {
  esumArticles,
  LANGUAGE_MODEL,
  parseDefinitions,
  parseEtymologies,
  parseInflections,
  parsePhraseology,
  readSynonymArticles,
} from './goroh';

const SUM = 'Тлумачний словник української мови (СУМ-11)';

/** A «Тлумачення» article block as goroh prints it. */
function definitionBlock(headword: string, remark: string, senses: string, source = SUM): string {
  return `<div class="article-block"><h2 class="page__sub-header"><span class="uppercase">${headword}</span> <span class="block-remark">${remark}</span></h2><div class="article-block__body">${senses}</div><div class="source-info">${source}</div></div>`;
}
const sense = (inner: string) => `<div class="interpret list-item">${inner}</div>`;
const formula = (text: string) => `<span class="interpret-formula">${text}</span>`;
const examples = (...items: string[]) =>
  `<div class="examples"><ul>${items.map((item) => `<li>${item}</li>`).join('')}</ul></div>`;

describe('parseDefinitions on the edges of a page', () => {
  it('skips a block with no headword and names a source-less one as left out', () => {
    const html = [
      '<div class="article-block"><div class="source-info">СУМ-11</div></div>',
      '<div class="article-block"><h2><span class="uppercase">КОСА́</span></h2></div>',
    ].join('');
    expect(parseDefinitions(html, 'коса')).toEqual({
      articles: [],
      leftOut: ['(no source): КОСА́'],
    });
  });

  it('reads labels from the titles of the head remark only, and plain labels of a sense', () => {
    const html = definitionBlock(
      'КОСА́',
      'и́, заст., <i><span title="жіночий рід">ж.</span></i>',
      [
        sense(
          `<span class="interpret-remark">перев. заст., невідоме <span title=""> </span></span>${formula('Заплетене волосся.')}`,
        ),
        sense(formula(' ')),
        sense('<span class="interpret-remark">розм.</span>'),
      ].join(''),
    );
    const [article] = parseDefinitions(html, 'коса').articles;
    expect(article?.labels).toEqual(['жіночий рід']);
    expect(article?.definitions).toStrictEqual([
      { text: 'Заплетене волосся.', labels: ['застаріле'] },
    ]);
    expect(article?.unmarkedExamples).toBe(false);
  });

  it('reads an Example without its marker, its brackets, or a citation it lacks', () => {
    const html = definitionBlock(
      'КОСА́',
      '',
      sense(
        formula('Заплетене волосся.') +
          examples(
            '<span class="example-text">* Образно. Коса до пояса.</span> <span class="example-source">(Н.-Лев. (Укр. літ.), 1956)</span>',
            '<span class="example-text">Руса коса.</span>',
            '<span class="example-text"> </span><span class="example-source">(Гончар)</span>',
            '<span class="example-source">(Гончар)</span>',
          ),
      ),
    );
    expect(parseDefinitions(html, 'коса').articles[0]?.examples).toStrictEqual([
      { text: 'Коса до пояса.', citation: 'Н.-Лев. (Укр. літ.), 1956' },
      { text: 'Руса коса.' },
    ]);
  });
});

describe('parsePhraseology on the edges of a page', () => {
  const block = (expression: string | undefined, remark: string, senses = '') =>
    `<div class="article-block"><h2>${expression === undefined ? '' : `<span>${expression}</span>`} <span class="block-remark">${remark}</span></h2>${senses}</div>`;
  const source = (text: string) => `<div class="source-info">${text}</div>`;

  it('cites the language model by the start of the note, and by a plain-word remark of a block', () => {
    const html = [
      block('лити воду', 'розм.'),
      source(`${LANGUAGE_MODEL} (згенеровано)`),
      block('лити сльози', 'чоловічий рід, рідковживане'),
      block('лити кулі', 'власна назва'),
      source('Фразеологічний словник'),
      block('лити як з відра', ''),
    ].join('');
    expect(
      parsePhraseology(html).map(({ expression, dictionary, languageModel, properName }) => ({
        expression,
        dictionary,
        languageModel,
        properName,
      })),
    ).toEqual([
      {
        expression: 'лити воду',
        dictionary: `${LANGUAGE_MODEL} (згенеровано)`,
        languageModel: true,
        properName: false,
      },
      {
        expression: 'лити сльози',
        dictionary: 'Фразеологічний словник',
        languageModel: true,
        properName: false,
      },
      {
        expression: 'лити кулі',
        dictionary: 'Фразеологічний словник',
        languageModel: false,
        properName: true,
      },
      { expression: 'лити як з відра', dictionary: '', languageModel: false, properName: false },
    ]);
  });

  it('marks a block of the language model by its remark alone, under any note', () => {
    const html = block('лити воду', 'фразеологізм') + source('Фразеологічний словник');
    expect(parsePhraseology(html)[0]?.languageModel).toBe(true);
  });

  it('drops a block with no expression and a sense with no Definition', () => {
    const html = [
      '<div class="article-block"><div class="interpret list-item">без заголовка</div></div>',
      block(' ', ''),
      block(
        'лити воду',
        '',
        sense(formula('Марно говорити.')) +
          sense(formula(' ')) +
          sense('<span>без тлумачення</span>'),
      ),
    ].join('');
    expect(
      parsePhraseology(html).map(({ expression, definitions }) => ({ expression, definitions })),
    ).toEqual([{ expression: 'лити воду', definitions: ['Марно говорити.'] }]);
  });
});

describe('parseInflections on the edges of a page', () => {
  it('skips a block with no header and gives a gloss only when the header has one', () => {
    const html = [
      '<div class="article-block"><div class="taglist"><a class="tag">іменник</a></div></div>',
      '<div class="article-block"><h2 class="page__sub-header">м’я́та <span class="short-interpret">рослина</span></h2><div class="taglist"><a class="tag">іменник</a></div></div>',
      '<div class="article-block"><h2 class="page__sub-header">м\'я́та</h2><div class="taglist"><a class="tag">дієприкметник</a></div></div>',
    ].join('');
    expect(parseInflections(html, "м'ята")).toStrictEqual([
      { headword: 'м’я́та', gloss: 'рослина', tags: ['іменник'] },
      { headword: "м'я́та", tags: ['дієприкметник'] },
    ]);
    expect(parseInflections(html, 'мʼята')).toHaveLength(2);
  });
});

describe('readSynonymArticles on the edges of a page', () => {
  it('reads an article with no source note, and a member with no note', () => {
    const html =
      '<div class="article-block"><h2><b>ко́са</b></h2><div class="article-block__body"><div class="list-item"><a>коси́ця</a></div><div class="list-item"><span>без слова</span></div></div></div>';
    expect(readSynonymArticles(html, 'коса')).toEqual([
      { headword: 'ко́са', sense: '', dictionary: '', members: [{ headword: 'коси́ця', note: '' }] },
    ]);
  });
});

describe('parseEtymologies on the edges of a page', () => {
  it('reads a card with no headword, and a variant gloss only for a variant that has both', () => {
    const html = [
      '<div class="card etymology-root"><div class="list-item circle">Без заголовка.</div></div>',
      '<div class="card etymology-root"><h2><span class="uppercase">ко́са</span></h2><div class="section-content">',
      '<div class="list-item"><span class="word">ко́сиця</span></div>',
      '<div class="list-item"><span class="short-interpret">без слова</span></div>',
      '<div class="list-item"><span class="word">ко́ска</span> <span class="short-interpret">мала коса</span></div>',
      '</div></div>',
    ].join('');
    const [untitled, kosa] = parseEtymologies(html);
    expect(untitled?.headword).toBe('');
    expect(kosa?.variantGlosses).toEqual({ коска: 'мала коса' });
    expect(esumArticles(html, 'коса').entries).toHaveLength(1);
  });
});
