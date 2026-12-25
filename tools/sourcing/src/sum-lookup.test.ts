import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { PoliteClient, type FetchResponse } from './polite-client';
import { SumDictionary, type SumAccess } from './sum';

const SITE = 'https://sum.in.ua/s/';
const WAYBACK = 'https://web.archive.org/web/';
const cdx = (slug: string) =>
  `https://web.archive.org/cdx/search/cdx?url=sum.in.ua/s/${slug}&filter=statuscode:200&fl=timestamp,original`;

const DEFAULT_TITLE = 'Словник української мови: в 11 томах';
const SHORT_NAME = 'Словник української мови в 11 томах';

/** A sum.in.ua page of the given article bodies, each followed by its own trailer. */
function sumPage(...articles: string[]): FetchResponse {
  return {
    status: 200,
    body: `<html><body>${articles.map((article) => `<div><div itemprop="articleBody">${article}</div></div>`).join('')}</body></html>`,
  };
}

const headline = (word: string) => `<strong itemprop="headline" class="title">${word}</strong>`;
const mark = (title: string, text = title) => `<abbr class="mark" title="${title}">${text}</abbr>`;

/** A network of the given pages; any other address fails like a dead host. */
async function lookUp(
  lemma: string,
  pages: Record<string, FetchResponse>,
  access: SumAccess = 'auto',
  cacheDir = mkdtempSync(join(tmpdir(), 'slovo-sum-')),
) {
  const asked: string[] = [];
  const client = new PoliteClient(
    (url) => {
      asked.push(decodeURI(url));
      const answer = pages[decodeURI(url)];
      return answer === undefined
        ? Promise.reject(new TypeError('fetch failed'))
        : Promise.resolve(answer);
    },
    { now: () => 0, sleep: () => Promise.resolve() },
    cacheDir,
    0,
  );
  const result = await new SumDictionary(client, access).lookUp(lemma);
  return { result, asked };
}

/** The articles of a page sum.in.ua itself serves for `мжичка`. */
async function articlesOf(...articles: string[]) {
  const { result } = await lookUp('мжичка', { [`${SITE}mzhychka`]: sumPage(...articles) });
  if (!result.found) throw new Error(`not found: ${result.tried.join('; ')}`);
  return result.articles;
}

const NOT_FOUND: FetchResponse = { status: 404, body: '' };
const ARTICLE = `<p>${headline('МЖИЧКА')}, и, ${mark('жіночий рід', 'жін.')} Дрібний дощ.</p>`;

describe('SumDictionary lookUp', () => {
  it('asks nothing when sum.in.ua is off', async () => {
    const { result, asked } = await lookUp('мжичка', {}, 'off');

    expect(result).toEqual({ found: false, tried: [] });
    expect(asked).toEqual([]);
  });

  it('reads the site alone in direct mode, naming a missing page and a dead host', async () => {
    const missing = await lookUp('мжичка', { [`${SITE}mzhychka`]: NOT_FOUND }, 'direct');
    expect(missing.result).toEqual({ found: false, tried: [`${SITE}mzhychka`] });
    expect(missing.asked).toEqual([`${SITE}mzhychka`]);

    const dead = await lookUp('мжичка', {}, 'direct');
    expect(dead.result).toEqual({ found: false, tried: [`${SITE}mzhychka (unreachable)`] });
    expect(dead.asked).toEqual([`${SITE}mzhychka`]);
  });

  it('does not turn to the archive when the site answers without the page', async () => {
    const { result, asked } = await lookUp('мжичка', {
      [`${SITE}mzhychka`]: sumPage('<p>no headline here</p>'),
    });

    expect(result).toEqual({ found: false, tried: [`${SITE}mzhychka`] });
    expect(asked).toEqual([`${SITE}mzhychka`]);
  });

  it('reads the newest valid copy of the page from the archive in wayback mode', async () => {
    const listing = [
      '20200101000000 http://sum.in.ua/s/mzhychka',
      '  20230101000000 https://sum.in.ua/S/Mzhychka/  ',
      '20210101000000 http://sum.in.ua/s/mzhychka',
      '20990101000000 http://sum.in.ua/s/mzhychkaa',
      '20990101000000 http://other.example/s/mzhychka',
      '20990101000000 not a url',
      '2099010100000 http://sum.in.ua/s/mzhychka',
      '209901010000000 http://sum.in.ua/s/mzhychka',
      'x20990101000000 http://sum.in.ua/s/mzhychka',
      '20990101000000x http://sum.in.ua/s/mzhychka',
      '20990101000000 http://sum.in.ua/s/mzhychka extra',
    ].join('\n');
    const copy = '20230101000000id_/https://sum.in.ua/S/Mzhychka/';
    const { result, asked } = await lookUp(
      'мжичка',
      {
        [cdx('mzhychka')]: { status: 200, body: listing },
        [`${WAYBACK}${copy}`]: sumPage(ARTICLE),
      },
      'wayback',
    );

    expect(asked).toEqual([cdx('mzhychka'), `${WAYBACK}${copy}`]);
    expect(result.found && result.articles.map((article) => article.source)).toEqual([
      {
        title: DEFAULT_TITLE,
        shortName: SHORT_NAME,
        url: `${SITE}mzhychka`,
        archivedUrl: `${WAYBACK}20230101000000/https://sum.in.ua/S/Mzhychka/`,
      },
    ]);
  });

  it('picks the newest copy whatever the order of the listing', async () => {
    const listing = [
      '20230101000000 http://sum.in.ua/s/mzhychka',
      '20240101000000 http://sum.in.ua/s/mzhychka',
      '20220101000000 http://sum.in.ua/s/mzhychka',
      '20240101000000 http://sum.in.ua/s/mzhychka',
    ].join('\n');
    const copy = `${WAYBACK}20240101000000id_/http://sum.in.ua/s/mzhychka`;
    const { asked } = await lookUp(
      'мжичка',
      { [cdx('mzhychka')]: { status: 200, body: listing }, [copy]: sumPage(ARTICLE) },
      'wayback',
    );

    expect(asked).toEqual([cdx('mzhychka'), copy]);
  });

  it('falls back to the archive when the site is dead, naming what the archive lacked', async () => {
    const copy = `${WAYBACK}20230101000000id_/http://sum.in.ua/s/mzhychka`;
    const listing = { status: 200, body: '20230101000000 http://sum.in.ua/s/mzhychka' };

    const found = await lookUp('мжичка', { [cdx('mzhychka')]: listing, [copy]: sumPage(ARTICLE) });
    expect(found.result.found).toBe(true);
    expect(found.asked).toEqual([`${SITE}mzhychka`, cdx('mzhychka'), copy]);

    const empty = await lookUp('мжичка', { [cdx('mzhychka')]: { status: 200, body: '' } });
    expect(empty.result).toEqual({
      found: false,
      tried: [`${SITE}mzhychka (Wayback Machine)`],
    });

    const missing = await lookUp('мжичка', { [cdx('mzhychka')]: NOT_FOUND });
    expect(missing.result).toEqual({
      found: false,
      tried: [`${SITE}mzhychka (Wayback Machine)`],
    });

    const lost = await lookUp('мжичка', { [cdx('mzhychka')]: listing, [copy]: NOT_FOUND });
    expect(lost.result).toEqual({
      found: false,
      tried: [`${SITE}mzhychka (Wayback Machine)`],
    });

    const noArticle = await lookUp('мжичка', { [cdx('mzhychka')]: listing, [copy]: sumPage() });
    expect(noArticle.result).toEqual({
      found: false,
      tried: [`${SITE}mzhychka (Wayback Machine)`],
    });

    const dead = await lookUp('мжичка', {});
    expect(dead.result).toEqual({
      found: false,
      tried: [`${SITE}mzhychka (Wayback Machine, unreachable)`],
    });
  });

  it('tries every spelling of a Lemma in turn and stops at the first found', async () => {
    const { result, asked } = await lookUp(
      'ґава',
      { [`${SITE}gava`]: NOT_FOUND, [`${SITE}ghava`]: sumPage(ARTICLE) },
      'direct',
    );

    expect(asked).toEqual([`${SITE}gava`, `${SITE}ghava`]);
    expect(result.found).toBe(true);
  });

  it('names every spelling it tried when none is found', async () => {
    const { result } = await lookUp('ґава', {}, 'direct');

    expect(result).toEqual({
      found: false,
      tried: [`${SITE}gava (unreachable)`, `${SITE}ghava (unreachable)`],
    });
  });
});

describe('a sum.in.ua article', () => {
  it('reads only pages that answer 200, and leaves an archive error page alone', async () => {
    const withArticle = (status: number) => ({ status, body: sumPage(ARTICLE).body });
    const listing = '20230101000000 http://sum.in.ua/s/mzhychka';
    const copy = `${WAYBACK}20230101000000id_/http://sum.in.ua/s/mzhychka`;
    const archived = { [cdx('mzhychka')]: { status: 200, body: listing } };

    const site = await lookUp('мжичка', { [`${SITE}mzhychka`]: withArticle(404) }, 'direct');
    const listed = await lookUp(
      'мжичка',
      { [cdx('mzhychka')]: { status: 404, body: listing }, [copy]: sumPage(ARTICLE) },
      'wayback',
    );
    const lost = await lookUp('мжичка', { ...archived, [copy]: withArticle(404) }, 'wayback');
    const errorPage = await lookUp(
      'мжичка',
      {
        ...archived,
        [copy]: { status: 200, body: `<title>Wayback Machine</title>${sumPage(ARTICLE).body}` },
      },
      'wayback',
    );

    expect(site.result.found).toBe(false);
    expect(listed.result.found).toBe(false);
    expect(lost.result.found).toBe(false);
    expect(errorPage.result).toEqual({
      found: false,
      tried: [`${SITE}mzhychka (Wayback Machine, unreachable)`],
    });
  });

  it('asks the site in direct mode even when the archive gave the page on an earlier run', async () => {
    const cacheDir = mkdtempSync(join(tmpdir(), 'slovo-sum-'));
    const copy = `${WAYBACK}20230101000000id_/http://sum.in.ua/s/mzhychka`;
    const archive = {
      [cdx('mzhychka')]: { status: 200, body: '20230101000000 http://sum.in.ua/s/mzhychka' },
      [copy]: sumPage(ARTICLE),
    };
    expect((await lookUp('мжичка', archive, 'auto', cacheDir)).result.found).toBe(true);

    const { asked } = await lookUp('мжичка', {}, 'direct', cacheDir);

    expect(asked).toEqual([`${SITE}mzhychka`]);
  });

  it('keeps the first homonym number and skips other marks in the grammar zone', async () => {
    const [article] = await articlesOf(
      `<p>${headline('КОСА')} 2 <sup>1</sup> 3, и, Волосся.</p>`,
    );

    expect(article?.homonymNumber).toBe(2);
    expect(article?.definitions).toEqual([{ text: 'Волосся.', labels: [] }]);
  });

  it('keeps every sentence of a Definition that runs into no Examples', async () => {
    const [article] = await articlesOf(
      `<p>${headline('КОСА')}, и. Волосся. Довге. <span class="tinok">//</span> Знаряддя. Гостре.</p>
       <p><abbr title="т">Ін.</abbr> текст. Ще.</p>`,
    );

    expect(article?.definitions).toEqual([
      { text: 'Волосся. Довге.', labels: [] },
      { text: 'Знаряддя. Гостре.', labels: [] },
      { text: 'Ін. текст. Ще.', labels: [] },
    ]);
  });

  it('reads the headword, its labels, the Definition and the cited Examples', async () => {
    const [article] = await articlesOf(
      `<p>${headline('МЖ<span class="stressed">И</span>ЧКА')}, и, ${mark('жіночий рід', 'жін.')} Дуже дрібні
      краплі. <i class="illus">Сіялася мжичка</i> <span class="s">(Юрій Смолич, Мир.., 1958,
      495)</span>; <i class="illus">Без автора</i>.</p>`,
    );

    expect(article).toEqual({
      headword: 'МЖИЧКА',
      labels: ['жіночий рід'],
      definitions: [{ text: 'Дуже дрібні краплі.', labels: [] }],
      examples: [
        { text: 'Сіялася мжичка', citation: 'Юрій Смолич, Мир.., 1958, 495' },
        { text: 'Без автора' },
      ],
      unmarkedExamples: false,
      source: { title: DEFAULT_TITLE, shortName: SHORT_NAME, url: `${SITE}mzhychka` },
    });
  });

  it('takes the volume from the line after the article, and the default title otherwise', async () => {
    const page = sumPage(ARTICLE);
    const withTom = {
      status: 200,
      body: page.body.replace(
        '</div></div>',
        '</div><p class="tom"><small>Словник, Том   4, 1973</small></p></div>',
      ),
    };
    const withOther = {
      status: 200,
      body: page.body.replace('</div></div>', '</div><p class="comm">Коментарі</p></div>'),
    };

    const tom = await lookUp('мжичка', { [`${SITE}mzhychka`]: withTom });
    const other = await lookUp('мжичка', { [`${SITE}mzhychka`]: withOther });

    expect(tom.result.found && tom.result.articles[0]?.source.title).toBe('Словник, Том 4, 1973');
    expect(other.result.found && other.result.articles[0]?.source.title).toBe(DEFAULT_TITLE);
  });

  it('reads a homonym number only before the labels', async () => {
    const numbered = await articlesOf(
      `<p>${headline('КОСА')}  12, и, ${mark('жіночий рід')} Заплетене волосся.</p>`,
    );
    const late = await articlesOf(
      `<p>${headline('КОСА')}, ${mark('жіночий рід')} 3 Заплетене волосся.</p>`,
    );
    const inside = await articlesOf(`<p>${headline('КОСА')}, и 2, Заплетене волосся.</p>`);

    expect(numbered[0]?.homonymNumber).toBe(12);
    expect(late[0]).not.toHaveProperty('homonymNumber');
    expect(inside[0]).not.toHaveProperty('homonymNumber');
  });

  it('opens the Definition at a capital letter right after a label', async () => {
    const [article] = await articlesOf(
      `<p>${headline('КОСА')}, и, ${mark('жіночий рід')}Заплетене волосся.</p>`,
    );

    expect(article?.definitions).toEqual([{ text: 'Заплетене волосся.', labels: [] }]);
  });

  it('opens the article at an Example when no Definition comes first', async () => {
    const [italic] = await articlesOf(
      `<p>${headline('КОСА')}, и, <i class="illus">Довга коса</i> <span class="s">(Іван Ле)</span></p>`,
    );
    const [citation] = await articlesOf(
      `<p>${headline('КОСА')}, и, <span class="s">(Іван Ле)</span> далі</p>`,
    );

    expect(italic?.definitions).toEqual([]);
    expect(italic?.examples).toEqual([{ text: 'Довга коса', citation: 'Іван Ле' }]);
    expect(citation?.unmarkedExamples).toBe(true);
  });

  it('skips a page block without a headline and keeps the others', async () => {
    const articles = await articlesOf('<p>Немає заголовка</p>', '<div>no paragraph</div>', ARTICLE);

    expect(articles.map((article) => article.headword)).toEqual(['МЖИЧКА']);
  });

  it('reads every meaning and its shades, with the labels in front of each', async () => {
    const [article] = await articlesOf(
      `<p>${headline('КОСА')}, и, ${mark('жіночий рід')} Волосся.</p>`,
      // The second article only checks that each page block is read on its own.
    );
    const [meanings] = await articlesOf(
      `<p>${headline('КОСА')}, и. Волосся <span class="zn">1</span>заплетене<br>.
       <span class="tinok">//</span> ${mark('розмовне', 'розм.')} Коса <i>взагалі</i> ${mark('переносне')} довга.</p>
       <p><span class="zn">2.</span> ;— Знаряддя.</p>
       <p>${mark('діалектне')}</p>
       <p></p>`,
    );

    expect(article?.definitions).toEqual([{ text: 'Волосся.', labels: [] }]);
    expect(meanings?.definitions).toEqual([
      { text: 'Волосся заплетене.', labels: [] },
      { text: 'Коса переносне довга.', labels: ['розмовне'] },
      { text: 'Знаряддя.', labels: [] },
    ]);
  });

  it('keeps a label in the middle of a Definition as its text', async () => {
    const [article] = await articlesOf(
      `<p>${headline('КОСА')}, и. Волосся ${mark('розмовне', 'розм.')} та <abbr title="т">ін.</abbr></p>`,
    );

    expect(article?.definitions).toEqual([{ text: 'Волосся розм. та ін.', labels: [] }]);
  });

  it('reads a label without a title by its own text', async () => {
    const [article] = await articlesOf(
      `<p>${headline('КОСА')}, <abbr class="mark">жін.</abbr> Волосся.</p>`,
    );

    expect(article?.labels).toEqual(['жін.']);
  });

  it('stops a meaning at a set phrase or a term', async () => {
    for (const marker of ['diam', 'tria', 'z']) {
      const [article] = await articlesOf(
        `<p>${headline('КОСА')}, и. Волосся. <span class="${marker}">♦</span> Стала фраза.
         <i class="illus">Фраза</i></p>`,
      );

      expect(article?.definitions).toEqual([{ text: 'Волосся.', labels: [] }]);
      expect(article?.examples).toEqual([]);
    }
  });

  it('adds nothing after the Examples to the Definition', async () => {
    const [article] = await articlesOf(
      `<p>${headline('КОСА')}, и. Волосся. <i class="illus">Коса</i> далі <span>теж</span></p>`,
    );

    expect(article?.definitions).toEqual([{ text: 'Волосся.', labels: [] }]);
  });

  it('marks Examples it cannot tell from the Definition, keeping its first sentence', async () => {
    const [run] = await articlesOf(
      `<p>${headline('КОСА')}, и. Волосся. Коса  до пояса <span class="s">(Іван Ле)</span></p>`,
    );
    const [twice] = await articlesOf(
      `<p>${headline('КОСА')}, и. Волосся. Довге. <i class="illus">Коса</i> <span class="s">(Іван Ле)</span>
       <span class="s">(Леся Українка)</span></p>`,
    );
    const [bare] = await articlesOf(
      `<p>${headline('КОСА')}, и. Волосся. <span class="s">(Іван Ле)</span></p>`,
    );
    const [one] = await articlesOf(
      `<p>${headline('КОСА')}, и. Волосся? <span class="s">(Іван Ле)</span></p>`,
    );

    expect(run?.definitions).toEqual([{ text: 'Волосся.', labels: [] }]);
    expect(run?.unmarkedExamples).toBe(true);
    expect(twice?.definitions).toEqual([{ text: 'Волосся. Довге.', labels: [] }]);
    expect(twice?.examples).toEqual([{ text: 'Коса', citation: 'Іван Ле' }]);
    expect(twice?.unmarkedExamples).toBe(true);
    expect(bare?.unmarkedExamples).toBe(true);
    expect(one?.definitions).toEqual([{ text: 'Волосся?', labels: [] }]);
  });

  it('marks the whole article when one meaning of several holds unmarked Examples', async () => {
    const [article] = await articlesOf(
      `<p>${headline('КОСА')}, и. Волосся. <i class="illus">Коса</i> <span class="s">(Іван Ле)</span></p>
       <p>Знаряддя. <span class="s">(Леся Українка)</span></p>`,
    );

    expect(article?.unmarkedExamples).toBe(true);
  });

  it('takes the brackets off the ends of a citation only', async () => {
    const [article] = await articlesOf(
      `<p>${headline('КОСА')}, и. Волосся. <i class="illus">А</i> <span class="s">Ле (1950)</span>;
       <i class="illus">Б</i> <span class="s">(Іван Ле) 1950</span></p>`,
    );

    expect(article?.examples).toEqual([
      { text: 'А', citation: 'Ле (1950' },
      { text: 'Б', citation: 'Іван Ле) 1950' },
    ]);
  });
});
