import { describe, expect, it } from 'vitest';

import { buildPlugIndex, plugDocuments, readPlugIndex, sentencesOf } from './plug';

const HEADER =
  '"path"|"doc.name"|"doc.date"|"doc.original"|"doc.orthography"|"doc.author"|"doc.translator"';
const METADATA = [
  HEADER,
  '"A/Author_One/first.txt"|"Перший твір"|"1901"|"UK"|"CONT"|"Іван Перший"|""',
  '"A/Author_One/second.txt"|"Другий ""твір"""|"1903-1905"|"UK"|""|"Іван Перший"|""',
  '"B/Author_Two/third.txt"|"Третій твір"|""|"UK"|"SKRY"|"Петро Другий"|""',
  '"C/No_Author/news.txt"|"Новина"|"1920"|"UK"|"CONT"|""|""',
  '"D/Translated/book.txt"|"Переклад"|"1910"|"UK"|"CONT"|"Автор"|"Перекладач"',
  '"E/Foreign/book.txt"|"Чуже"|"1910"|"RU"|"CONT"|"Автор"|""',
  '"F/Zhelekhivka/book.txt"|"Желехівка"|"1890"|"UK"|"ZHEL"|"Автор"|""',
].join('\n');

describe('plugDocuments', () => {
  it('keeps only authored Ukrainian originals in a modern orthography', () => {
    const documents = plugDocuments(METADATA);

    expect([...documents.keys()]).toEqual([
      'A/Author_One/first.txt',
      'A/Author_One/second.txt',
      'B/Author_Two/third.txt',
    ]);
    expect(documents.get('A/Author_One/second.txt')).toEqual({
      author: 'Іван Перший',
      work: 'Другий "твір"',
      year: 1903,
    });
    expect(documents.get('B/Author_Two/third.txt')?.year).toBeUndefined();
  });
});

describe('sentencesOf', () => {
  it('splits a text into whole sentences of 40 to 220 characters', () => {
    const text = [
      'Короткий рядок.',
      'Старий гуторив з онуком біля хати до самого вечора. А потім пішов спати, бо втомився за день.',
      'Тут обрізане речення без кінця… І ще [примітка] у дужках, яку редактор вставив у текст.',
    ].join('\n');

    expect(sentencesOf(text)).toEqual([
      'Старий гуторив з онуком біля хати до самого вечора.',
      'А потім пішов спати, бо втомився за день.',
    ]);
  });
});

/** A lemmatiser over a fixed table, asked only for the forms the texts have. */
function lemmatiser(table: Record<string, string>) {
  const asked: string[] = [];
  return {
    asked,
    lemmatise: (forms: ReadonlySet<string>) => {
      asked.push(...forms);
      return new Map(
        Object.entries(table)
          .filter(([form]) => forms.has(form))
          .map(([form, lemma]) => [form, [lemma]]),
      );
    },
  };
}

describe('buildPlugIndex', () => {
  const texts = [
    {
      path: 'A/Author_One/first.txt',
      text: 'Старий гуторив з онуком біля хати до самого вечора. Гуторили й сусіди про давні часи.',
    },
    {
      path: 'B/Author_Two/third.txt',
      text: 'Дід довго гуторив з нами про війну, і ніхто його не перебивав.',
    },
    { path: 'C/No_Author/news.txt', text: 'Газета гуторила про вибори в повіті цілий місяць.' },
  ];

  it('counts a Lemma in every kept text and keeps one sentence per document', () => {
    const { lemmatise, asked } = lemmatiser({ гуторив: 'гуторити', гуторили: 'гуторити' });
    const usage = readPlugIndex(
      buildPlugIndex({ documents: plugDocuments(METADATA), texts: () => texts, lemmatise }),
    );

    expect(usage('гуторити')).toEqual({
      count: 3,
      sentences: [
        {
          text: 'Старий гуторив з онуком біля хати до самого вечора.',
          author: 'Іван Перший',
          work: 'Перший твір',
          year: 1901,
        },
        {
          text: 'Дід довго гуторив з нами про війну, і ніхто його не перебивав.',
          author: 'Петро Другий',
          work: 'Третій твір',
        },
      ],
    });
    expect(usage('вечір')).toBeUndefined();
    expect(asked).not.toContain('гуторила');
  });

  it('keeps one sentence per author, chosen the same whatever order the texts come in', () => {
    const many = ['Анна', 'Борис', 'Віра', 'Галина', 'Данило', 'Євген'].map((name, at) => ({
      path: `${name}/text.txt`,
      author: name,
      text: `Сусід ${name} гуторив про погоду біля воріт номер ${String(at)}. Сусід ${name} гуторив про жнива на полі за річкою.`,
    }));
    const metadata = [
      HEADER,
      ...many.map(({ path, author }) => `"${path}"|"Твір"|"1900"|"UK"|"CONT"|"${author}"|""`),
    ].join('\n');
    const build = (texts: typeof many) =>
      readPlugIndex(
        buildPlugIndex({
          documents: plugDocuments(metadata),
          texts: () => texts,
          lemmatise: lemmatiser({ гуторив: 'гуторити' }).lemmatise,
        }),
      )('гуторити');

    const forward = build(many);
    const backward = build([...many].reverse());

    expect(forward?.count).toBe(12);
    const authors = forward?.sentences.map(({ author }) => author) ?? [];
    expect(new Set(authors).size).toBe(3);
    expect(backward).toEqual(forward);
  });
});
