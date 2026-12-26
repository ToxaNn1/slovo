import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { sourceWords, type Fetch, type SourcingOptions, type SourcingResult } from './index';
import { gracUrl } from './grac';
import { matchKey } from './text';
import { editionWithSnapshot, seededRandom, ukSeedSnapshot } from './test-support';

const fixturesDir = fileURLToPath(new URL('../fixtures/', import.meta.url));
const GOROH = 'https://goroh.pp.ua/';

function fixture(file: string): string {
  return readFileSync(join(fixturesDir, file), 'utf8');
}

/** An article of the СУМ-11 dump: a headword paragraph and its Example paragraphs. */
function dumpArticle(head: string, ...examples: string[]): string {
  return [
    `<div style="margin-left:1em">${head}</div>`,
    ...examples.map((example) => `<div style="margin-left:3em">${example}</div>`),
  ].join('\\n');
}

/**
 * goroh answers with the given pages, keyed by section and Lemma (`Синонімія/коса`),
 * and with its "not found" page otherwise; sum.in.ua with `sum` when given; any
 * other host fails like a dead one.
 */
function network(pages: Record<string, string> = {}, sum?: string) {
  const requests: string[] = [];
  const fetch: Fetch = (url) => {
    const address = decodeURI(url);
    requests.push(address);
    if (address.startsWith(GOROH)) {
      const page = pages[address.slice(GOROH.length)];
      return Promise.resolve(
        page === undefined
          ? { status: 404, body: fixture('goroh/not-found.html') }
          : { status: 200, body: page },
      );
    }
    const extra = pages[address];
    if (extra !== undefined) return Promise.resolve({ status: 200, body: extra });
    if (sum !== undefined && address.startsWith('https://sum.in.ua/')) {
      return Promise.resolve({ status: 200, body: sum });
    }
    return Promise.reject(new TypeError(`fetch failed: ${address}`));
  };
  return { fetch, requests };
}

function options(overrides: Partial<SourcingOptions> & { fetch: Fetch }): SourcingOptions {
  const workDir = mkdtempSync(join(tmpdir(), 'slovo-sourcing-'));
  let time = 0;
  return {
    lemmaList: '',
    edition: editionWithSnapshot(),
    outDir: join(workDir, 'review'),
    cacheDir: join(workDir, 'cache'),
    clock: {
      now: () => time,
      sleep: (ms: number) => {
        time += ms;
        return Promise.resolve();
      },
    },
    random: seededRandom(),
    ...overrides,
  };
}

function reportOf(result: SourcingResult) {
  if (!result.ok) throw new Error(`The run failed: ${result.errors.join('; ')}`);
  return result.report;
}

/** A СУМ-11 article of шпунт that gives everything goroh's inflection would. */
const SHPUNT = dumpArticle(
  '<font color="maroon"><b>ШПУ́НТ</b></font>, а, <i>ч.</i> Виступ на ребрі дошки.',
  '<span class="ex"><font color="blue"><i>Дошки йшли в шпунт.</i></font> <font color="dodgerblue">(Іван Ле, 1950)</font>.</span>',
);

/** A СУМ-11 article of шпунтик that only points at шпунт. */
const SHPUNTYK = dumpArticle(
  '<font color="maroon"><b>ШПУ́НТИК</b></font>, а, <i>ч.</i> Те саме, що <b>шпу́нт</b>.',
);

/** A goroh page of article blocks, as the «Синонімія» and «Тлумачення» pages print them. */
function gorohPage(blocks: readonly string[]): string {
  return `<html><body>${blocks.join('')}</body></html>`;
}

function synonymBlock(lemma: string, sense: string, dictionary: string, members: string[]): string {
  const items = members.map((member) => `<div class="list-item"><a>${member}</a></div>`).join('');
  const gloss = sense === '' ? '' : ` <span class="short-interpret">${sense}</span>`;
  return `<div class="article-block"><h2><b>${lemma}</b>${gloss}</h2><div class="article-block__body">${items}</div><div class="source-info">${dictionary}</div></div>`;
}

function definitionBlock(headword: string, dictionary: string): string {
  return `<div class="article-block"><h2><span class="uppercase">${headword}</span></h2><div class="source-info">${dictionary}</div></div>`;
}

const dump: Record<string, string> = {
  шпунт: SHPUNT,
  шпунтик: SHPUNTYK,
  // Two homonyms, the first only pointing at another Lemma.
  коса: [
    dumpArticle('<font color="maroon"><b>КОСА́¹</b></font>, и́, <i>ж.</i> Те саме, що <b>шпу́нт</b>.'),
    dumpArticle(
      '<font color="maroon"><b>КОСА́²</b></font>, и́, <i>ж.</i> Знаряддя для косіння трави.',
    ),
  ].join('\\n'),
  // A noun of two genders, so the inflection dictionary is asked for the gender.
  нечепура: dumpArticle(
    '<font color="maroon"><b>НЕЧЕПУ́РА</b></font>, и, <i>ч. і ж.</i> Неохайна людина.',
  ),
  // An adverb: stressed, with its part of speech, and no gender to look for.
  навзгинці: dumpArticle('<font color="maroon"><b>НАВЗГИ́НЦІ</b></font>, <i>присл.</i> Зігнувшись.'),
  // No Definition at all after the grammar.
  шпунтина: dumpArticle('<font color="maroon"><b>ШПУНТИ́НА</b></font>, и, <i>ж.</i>'),
  // Points at itself.
  шпунтище: dumpArticle(
    '<font color="maroon"><b>ШПУНТИ́ЩЕ</b></font>, а, <i>с.</i> Те саме, що <b>шпунти́ще</b>.',
  ),
  // Points at шпунтик, which points at шпунт: followed one step only.
  шпунтичок: dumpArticle(
    '<font color="maroon"><b>ШПУНТИЧО́К</b></font>, чка́, <i>ч.</i> Те саме, що <b>шпу́нтик</b>.',
  ),
  // Points at жмак, which only Грінченко has.
  жмачок: dumpArticle(
    '<font color="maroon"><b>ЖМАЧО́К</b></font>, чка́, <i>ч.</i> Те саме, що <b>жма́к</b>.',
  ),
};

Object.assign(dump, {
  // Homonyms, the second with no Definition.
  гуля: [
    dumpArticle('<font color="maroon"><b>ГУ́ЛЯ¹</b></font>, і, <i>ж.</i> Ґуля на лобі.'),
    dumpArticle('<font color="maroon"><b>ГУ́ЛЯ²</b></font>, і, <i>ж.</i>'),
  ].join('\\n'),
  // СУМ-11 spells it with г.
  ґудзь: dumpArticle('<font color="maroon"><b>ГУ́ДЗЬ</b></font>, я, <i>ч.</i> Застібка на одязі.'),
  // No stress mark and no Definition.
  гузир: dumpArticle('<font color="maroon"><b>ГУЗИР</b></font>, а, <i>ч.</i>'),
  // A plural-only noun.
  ночви: dumpArticle(
    '<font color="maroon"><b>НО́ЧВИ</b></font>, ов, <i>мн.</i> Довга дерев’яна посудина.',
  ),
});

const HRINCHENKO = new Map([
  [matchKey('жмак'), [{ headword: 'жмак', gloss: 'м. Комокъ.', sigla: [] }]],
]);

function run(overrides: Partial<SourcingOptions> = {}, pages: Record<string, string> = {}) {
  const net = network(pages);
  const runOptions = options({
    fetch: net.fetch,
    sumArticle: (lemma) => dump[lemma],
    ...overrides,
  });
  return { net, runOptions, result: sourceWords(runOptions) };
}

function draftFile(outDir: string, file: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(outDir, 'words', file), 'utf8')) as Record<string, unknown>;
}

describe('sourceWords: the Lemma list', () => {
  it.each([
    ['шпунт ?', 'Expected "<lemma> <category id> <rarity>"'],
    ['шпунт ? 3 4', 'Expected "<lemma> <category id> <rarity>"'],
    ['шпу́нт ? 3', 'Write the Lemma "шпу́нт" without stress marks'],
    ['шпунт no-such-category 3', 'Unknown Category "no-such-category"'],
    ['шпунт ? 6', 'Rarity "6" is not a whole number from 1 to 5'],
    ['шпунт ? 0', 'Rarity "0" is not a whole number from 1 to 5'],
  ])('refuses the line %j: %s', async (line, error) => {
    const result = await run({ lemmaList: `${line}\n` }).result;

    expect(result.ok).toBe(false);
    expect(result.ok ? [] : result.errors.join('\n')).toContain(error);
  });

  it('refuses a Category that requires a Word History', async () => {
    const edition = editionWithSnapshot();
    const [category] = edition.config.categoriesRequiringHistory;
    expect(category).toBeDefined();

    const result = await run({ lemmaList: `шпунт ${String(category)} 3\n`, edition }).result;

    expect(result.ok ? [] : result.errors.join('\n')).toContain(
      `Category "${String(category)}" requires a Word History, which the tool does not source`,
    );
  });

  it('refuses a line with a stressed Lemma even when its rarity is right', async () => {
    const result = await run({ lemmaList: 'шпу́нт ? 3\n' }).result;

    expect(result.ok ? [] : result.errors).toHaveLength(1);
  });

  it('flags a draft whose Category is "?" and gives a named one to the draft', async () => {
    const category = editionWithSnapshot().config.categories.find(
      (each) => !editionWithSnapshot().config.categoriesRequiringHistory.includes(each.id),
    )?.id;
    const { runOptions, result } = run({
      lemmaList: `шпунт ?\t3\nшпунтик ${String(category)} 3\n`,
    });
    const report = reportOf(await result);

    const [unassigned, named] = report.lemmas;
    expect(unassigned?.drafts[0]?.flags).toEqual([
      {
        kind: 'category-unassigned',
        message: 'The list left the Category as "?": assign one before `content check`',
      },
    ]);
    expect(draftFile(runOptions.outDir, unassigned?.drafts[0]?.file ?? '')).not.toHaveProperty(
      'categoryId',
    );
    expect(named?.drafts[0]?.flags.map((flag) => flag.kind)).not.toContain('category-unassigned');
    expect(draftFile(runOptions.outDir, named?.drafts[0]?.file ?? '')).toMatchObject({
      categoryId: category,
    });
  });
});

describe('sourceWords: usage', () => {
  it('names the rarity and the Zipf as evidence, and asks neither corpus by default', async () => {
    const { net, result } = run({ lemmaList: 'шпунт ? 3\n', zipf: () => 1.234 });
    const [draft] = reportOf(await result).lemmas[0]?.drafts ?? [];

    expect(draft?.summary.evidence).toBe('rarity 3 · Zipf 1.23');
    expect(draft).not.toHaveProperty('usage');
    expect(net.requests.some((address) => address.includes('grac'))).toBe(false);
  });

  it('adds the ГРАК hits and the PluG usage when they are asked', async () => {
    const plug = { count: 4, sentences: [] };
    const { result } = run(
      {
        lemmaList: 'шпунт ? 3\n',
        grac: 'on',
        plug: (lemma) => (lemma === 'шпунт' ? plug : undefined),
      },
      { [decodeURI(gracUrl('шпунт'))]: fixture('grac/dzvonar.json') },
    );
    const [draft] = reportOf(await result).lemmas[0]?.drafts ?? [];

    expect(draft?.summary.evidence).toMatch(/^rarity 3 · Zipf 0\.00 · ГРАК \d+$/);
    expect(draft?.usage?.plug).toEqual(plug);
    expect(draft?.usage?.grac).toBeDefined();
  });

  it('keeps the PluG usage alone when ГРАК is off', async () => {
    const plug = { count: 4, sentences: [] };
    const { result } = run({ lemmaList: 'шпунт ? 3\n', plug: () => plug });
    const [draft] = reportOf(await result).lemmas[0]?.drafts ?? [];

    expect(Object.keys(draft?.usage ?? {})).toEqual(['plug']);
    expect(draft?.summary.evidence).toBe('rarity 3 · Zipf 0.00');
  });

  it('keeps the ГРАК usage alone when PluG has none', async () => {
    const { result } = run(
      { lemmaList: 'шпунт ? 3\n', grac: 'on' },
      { [decodeURI(gracUrl('шпунт'))]: fixture('grac/dzvonar.json') },
    );
    const [draft] = reportOf(await result).lemmas[0]?.drafts ?? [];

    expect(Object.keys(draft?.usage ?? {})).toEqual(['grac']);
  });
});

describe('sourceWords: cross-references', () => {
  it('drops a Lemma that only points at a Word of the Edition', async () => {
    const [word] = ukSeedSnapshot().words;
    const edition = editionWithSnapshot({ [String(word?.id)]: { ...word, lemma: 'шпунт' } });
    const { result } = run({ lemmaList: 'шпунтик ? 3\n', edition });
    const [outcome] = reportOf(await result).lemmas;

    expect(outcome?.drafts).toEqual([]);
    expect(outcome?.flags).toEqual([
      {
        kind: 'cross-reference',
        message:
          '"шпунтик" only points at "шпунт" («Те саме, що шпу́нт.»), already a Word of the Edition: left out',
      },
    ]);
  });

  it('follows a Lemma that points at an Idiom text, which is no Word', async () => {
    const [idiom] = ukSeedSnapshot().idioms;
    const edition = editionWithSnapshot({ [String(idiom?.id)]: { ...idiom, expression: 'шпунт' } });
    const { result } = run({ lemmaList: 'шпунтик ? 3\n', edition });
    const [outcome] = reportOf(await result).lemmas;

    expect(outcome?.drafts.map((draft) => draft.summary.text)).toEqual(['шпунт']);
    expect(outcome?.flags.map((flag) => flag.kind)).toEqual(['followed-reference']);
  });

  it('drops a Lemma that points at a word of Zipf 2.5 exactly', async () => {
    const { result } = run({
      lemmaList: 'шпунтик ? 3\n',
      zipf: (lemma) => (lemma === 'шпунт' ? 2.5 : 0),
    });
    const [outcome] = reportOf(await result).lemmas;

    expect(outcome?.flags[0]?.message).toContain('a common word (Zipf 2.50): left out');
  });
});

describe('sourceWords: a Lemma no dictionary has', () => {
  it('asks neither sum.in.ua nor its archive unless the run says so', async () => {
    const { net, result } = run({ lemmaList: 'жмакуля ? 3\n' });
    const [outcome] = reportOf(await result).lemmas;

    expect(net.requests.filter((address) => !address.startsWith(GOROH))).toEqual([]);
    expect(outcome?.flags).toEqual([
      {
        kind: 'no-entry',
        message: `No dictionary entry found; tried ${GOROH}Тлумачення/жмакуля`,
      },
    ]);
  });

  it('names what sum.in.ua has when it has no article of the Lemma', async () => {
    const net = network({}, fixture('sum/kosa.html'));
    const result = await sourceWords(
      options({ lemmaList: 'косарка ? 3\n', fetch: net.fetch, sumAccess: 'direct' }),
    );
    const [outcome] = reportOf(result).lemmas;

    expect(outcome?.drafts).toEqual([]);
    expect(outcome?.flags).toHaveLength(1);
    expect(outcome?.flags[0]?.kind).toBe('no-entry');
    expect(outcome?.flags[0]?.message).toMatch(
      /^https:\/\/sum\.in\.ua\/s\/\S+ has no article for "косарка" \(it has КОСА, КОСА, КОСА, КОСА\)$/,
    );
  });
});

describe('sourceWords: the articles a Lemma is drafted from', () => {
  it('reads the list with any run of blanks between the fields', async () => {
    const result = await run({ lemmaList: 'шпунт   ?  3\n' }).result;

    expect(reportOf(result).lemmas.map((outcome) => outcome.lemma)).toEqual(['шпунт']);
  });

  it('adds no flag of its own to a Lemma whose article gives everything', async () => {
    const { net, result } = run({ lemmaList: 'шпунт ? 3\n' });
    const [outcome] = reportOf(await result).lemmas;

    expect(outcome?.flags).toEqual([]);
    expect(net.requests).not.toContain(`${GOROH}Словозміна/шпунт`);
  });

  it('flags the goroh articles that come from no explanatory dictionary', async () => {
    const { result } = run(
      { lemmaList: 'жмакуля ? 3\n' },
      {
        'Тлумачення/жмакуля': gorohPage([
          definitionBlock('ЖМАКУЛЯ', 'Словник іншомовних слів'),
          definitionBlock('ЖМАКУЛЯ', ''),
        ]),
      },
    );
    const [outcome] = reportOf(await result).lemmas;

    expect(outcome?.flags).toEqual([
      {
        kind: 'check',
        message:
          "goroh articles left out because they don't come from an explanatory dictionary: Словник іншомовних слів: ЖМАКУЛЯ; (no source): ЖМАКУЛЯ",
      },
      expect.objectContaining({ kind: 'no-entry' }),
    ]);
  });

  it('names every address it tried when no dictionary has the Lemma', async () => {
    const net = network();
    const result = await sourceWords(
      options({ lemmaList: 'жмакуля ? 3\n', fetch: net.fetch, sumAccess: 'direct' }),
    );
    const [outcome] = reportOf(result).lemmas;

    expect(outcome?.flags[0]?.message).toMatch(
      new RegExp(
        `^No dictionary entry found; tried ${GOROH}Тлумачення/жмакуля, https://sum\\.in\\.ua/\\S+ \\(unreachable\\)`,
      ),
    );
  });

  it('drafts a Lemma sum.in.ua has no article of from Грінченко', async () => {
    const net = network({}, fixture('sum/kosa.html'));
    const result = await sourceWords(
      options({
        lemmaList: 'жмак ? 3\n',
        fetch: net.fetch,
        sumAccess: 'direct',
        hrinchenko: HRINCHENKO,
      }),
    );
    const [outcome] = reportOf(result).lemmas;

    expect(outcome?.drafts.map((draft) => draft.headword)).toEqual(['жмак']);
    expect(outcome?.flags).toEqual([]);
  });

  it('drafts an article that gives no Definition as it is', async () => {
    const { result } = run({ lemmaList: 'шпунтина ? 3\n' });
    const [outcome] = reportOf(await result).lemmas;

    expect(outcome?.drafts).toHaveLength(1);
    expect(outcome?.flags.map((flag) => flag.kind)).not.toContain('fetch-failed');
  });

  it('drafts an article that points at its own Lemma, following nothing', async () => {
    const { result } = run({ lemmaList: 'шпунтище ? 3\n' });
    const [outcome] = reportOf(await result).lemmas;

    expect(outcome?.drafts.map((draft) => draft.summary.text)).toEqual(['шпунтище']);
    expect(outcome?.flags).toEqual([]);
  });

  it('follows a cross-reference one step only', async () => {
    const { result } = run({ lemmaList: 'шпунтичок ? 3\n' });
    const [outcome] = reportOf(await result).lemmas;

    expect(outcome?.drafts.map((draft) => draft.summary.text)).toEqual(['шпунтик']);
    expect(outcome?.flags).toEqual([
      {
        kind: 'followed-reference',
        message:
          '"шпунтичок" only points at "шпунтик" («Те саме, що шпу́нтик.»): drafted "шпунтик" instead',
      },
    ]);
  });

  it('puts the followed reference first on a draft from Грінченко', async () => {
    const { result } = run({ lemmaList: 'жмачок ? 3\n', hrinchenko: HRINCHENKO });
    const [outcome] = reportOf(await result).lemmas;

    expect(outcome?.drafts.map((draft) => draft.headword)).toEqual(['жмак']);
    expect(outcome?.flags.map((flag) => flag.kind)).toEqual(['followed-reference']);
  });

  it('asks the inflection dictionary for a noun the article gives no gender', async () => {
    const { net, result } = run({ lemmaList: 'нечепура ? 3\n' });
    const [outcome] = reportOf(await result).lemmas;

    expect(net.requests).toContain(`${GOROH}Словозміна/нечепура`);
    expect(outcome?.flags).toEqual([
      {
        kind: 'check',
        message:
          'goroh has no inflection entry: Stress and grammar come from the explanatory dictionary only',
      },
    ]);
  });

  it('asks no inflection for an adverb, which has no gender', async () => {
    const { net, result } = run({ lemmaList: 'навзгинці ? 3\n' });
    const [outcome] = reportOf(await result).lemmas;

    expect(net.requests).not.toContain(`${GOROH}Словозміна/навзгинці`);
    expect(outcome?.flags).toEqual([]);
  });

  it('flags no missing inflection when goroh has one', async () => {
    const { result } = run(
      { lemmaList: 'нечепура ? 3\n' },
      {
        'Словозміна/нечепура': fixture('goroh/inflection-kosa.html').replaceAll('коса', 'нечепура'),
      },
    );
    const [outcome] = reportOf(await result).lemmas;

    expect(outcome?.flags.map((flag) => flag.message)).not.toContain(
      'goroh has no inflection entry: Stress and grammar come from the explanatory dictionary only',
    );
  });

  it('drafts homonyms apart, follows none of them and leaves goroh Synonyms to assign', async () => {
    const { net, result } = run(
      { lemmaList: 'коса ? 3\n', grac: 'on' },
      {
        'Синонімія/коса': gorohPage([
          synonymBlock('коса', 'волосся', 'Словник синонімів', ['ко́сиця', 'кі́ска']),
          synonymBlock('коса', '', 'Словник синонімів', ['ли́тівка']),
        ]),
        'Етимологія/коса': fixture('goroh/etymology-kosa.html'),
        [decodeURI(gracUrl('коса'))]: fixture('grac/dzvonar.json'),
      },
    );
    const [outcome] = reportOf(await result).lemmas;

    expect(outcome?.drafts).toHaveLength(2);
    expect(net.requests.filter((address) => address.includes('grac')).length).toBeLessThanOrEqual(
      1,
    );
    expect(outcome?.flags.slice(0, 2)).toEqual([
      {
        kind: 'homonym',
        message:
          'The dictionary has 2 homonyms, drafted as separate Words; check each one is worth keeping',
      },
      {
        kind: 'needs-assignment',
        message:
          'goroh Synonyms are per sense; assign them by hand: волосся: косиця, кіска; (no gloss): литівка',
      },
    ]);
    expect(outcome?.flags[2]?.kind).toBe('needs-assignment');
    expect(outcome?.flags[2]?.message).toMatch(/^ЕСУМ articles to assign by hand: \S/);
    expect(outcome?.flags).toHaveLength(3);
  });

  it('leaves nothing to assign on homonyms goroh has no Synonyms or ЕСУМ article for', async () => {
    const { result } = run({ lemmaList: 'коса ? 3\n' });
    const [outcome] = reportOf(await result).lemmas;

    expect(outcome?.flags.map((flag) => flag.kind)).toEqual(['homonym']);
  });
});

function etymologyCard(
  headword: string,
  gloss: string,
  variants: readonly { word: string; gloss?: string }[] = [],
): string {
  const glossed = gloss === '' ? '' : ` <span class="short-interpret">${gloss}</span>`;
  const items = variants
    .map(
      (variant) =>
        `<div class="list-item"><span class="word">${variant.word}</span>${
          variant.gloss === undefined
            ? ''
            : ` <span class="short-interpret">${variant.gloss}</span>`
        }</div>`,
    )
    .join('');
  return `<div class="card etymology-root"><h2><span class="uppercase">${headword}</span>${glossed}</h2><div class="list-item circle">Неясне.</div><div class="section-content">${items}</div></div>`;
}

describe('sourceWords: a Lemma only ЕСУМ explains', () => {
  it('drafts it from the glosses of the articles it heads, none quoted', async () => {
    const { result, runOptions } = run(
      { lemmaList: 'жмакуля ? 3\n' },
      {
        'Етимологія/жмакуля': gorohPage([
          etymologyCard('жмакуля', '«грудка»'),
          etymologyCard('жмакуля', '«тс.»'),
          etymologyCard('жмакуля', ''),
          etymologyCard('жмаку́ля', '«жмут»'),
        ]),
      },
    );
    const [outcome] = reportOf(await result).lemmas;
    const [draft] = outcome?.drafts ?? [];

    expect(outcome?.flags).toEqual([]);
    expect(draft?.headword).toBe('жмакуля');
    expect(draft?.summary).toMatchObject({
      text: 'жмакуля',
      group: '?',
      examples: 0,
      definition: '',
    });
    expect(draft?.issues).toContain(
      'sources: no normative dictionary has the Lemma yet; cite one that proves the Word',
    );
    expect(draft?.flags).toContainEqual({
      kind: 'write-fresh',
      message:
        'No explanatory dictionary has the Lemma; ЕСУМ glosses it «грудка» (article «жмакуля») / «жмут» (article «жмаку́ля»). The gloss is a basis, never a quote: write the Definition fresh and prove the Word in a normative dictionary',
    });
    expect(draftFile(runOptions.outDir, draft?.file ?? '')).toMatchObject({
      sources: [
        {
          title: 'Горох: етимологія (Етимологічний словник української мови)',
          url: `${GOROH}Етимологія/жмакуля`,
        },
      ],
    });
  });

  it('names the article that lists the Lemma under another headword', async () => {
    const { result, runOptions } = run(
      { lemmaList: 'жмакуля language-speech 3\n' },
      {
        'Етимологія/жмакуля': gorohPage([
          etymologyCard('жмакати', '«м’яти»', [{ word: 'жмаку́ля', gloss: '«грудка»' }]),
        ]),
      },
    );
    const [draft] = reportOf(await result).lemmas[0]?.drafts ?? [];

    expect(draft?.summary.group).toBe('language-speech');
    expect(draftFile(runOptions.outDir, draft?.file ?? '')).toMatchObject({
      categoryId: 'language-speech',
      sources: [
        {
          title: 'Горох: етимологія (Етимологічний словник української мови, стаття «жмакати»)',
        },
      ],
    });
  });

  it('drafts nothing from ЕСУМ articles that only say «тс.»', async () => {
    const { result } = run(
      { lemmaList: 'жмакуля ? 3\n' },
      { 'Етимологія/жмакуля': gorohPage([etymologyCard('жмакуля', '«тс.»')]) },
    );
    const [outcome] = reportOf(await result).lemmas;

    expect(outcome?.drafts).toEqual([]);
    expect(outcome?.flags.map((flag) => flag.kind)).toEqual(['no-entry']);
  });
});

describe('sourceWords: a Lemma only Грінченко has', () => {
  it('gives the writer every article of Грінченко as the basis, with its sigla', async () => {
    const hrinchenko = new Map([
      [
        matchKey('жмак'),
        [
          { headword: 'жмак', gloss: 'м. Комокъ.', sigla: ['Мнж.', 'Вх. Зн.'] },
          { headword: 'жмак', gloss: 'м. Жмыхъ.', sigla: [] },
        ],
      ],
    ]);
    const { result } = run({ lemmaList: 'жмак ? 3\n', hrinchenko });
    const [draft] = reportOf(await result).lemmas[0]?.drafts ?? [];

    expect(draft?.summary).toMatchObject({ text: 'жмак', group: '?', examples: 0, definition: '' });
    expect(draft?.flags).toContainEqual({
      kind: 'write-fresh',
      message:
        'No explanatory dictionary has the Lemma; Грінченко does: «м. Комокъ.» (Мнж.; Вх. Зн.) / «м. Жмыхъ.». Its Russian gloss is a basis, never a quote: write the Definition fresh; a folklore Example may be an Example lead',
    });
  });

  it('drafts nothing when Грінченко lists no article under the Lemma', async () => {
    const { result } = run({
      lemmaList: 'жмак ? 3\n',
      hrinchenko: new Map([[matchKey('жмак'), []]]),
    });
    const [outcome] = reportOf(await result).lemmas;

    expect(outcome?.drafts).toEqual([]);
    expect(outcome?.flags.map((flag) => flag.kind)).toEqual(['no-entry']);
  });
});

describe('sourceWords: a draft from an article', () => {
  it('drafts the headword as printed, with no flag of its own', async () => {
    const { result } = run({ lemmaList: 'шпунт language-speech 3\n' });
    const [draft] = reportOf(await result).lemmas[0]?.drafts ?? [];

    expect(draft?.headword).toBe('шпу́нт');
    expect(draft?.flags).toEqual([]);
    expect(draft?.summary).toEqual({
      text: 'шпунт',
      group: 'language-speech',
      examples: 1,
      definition: 'Виступ на ребрі дошки.',
      evidence: 'rarity 3 · Zipf 0.00',
    });
  });

  it('numbers each homonym and names its first Definition', async () => {
    const { result } = run({ lemmaList: 'гуля ? 3\n' });
    const [first, second] = reportOf(await result).lemmas[0]?.drafts ?? [];

    expect([first?.headword, second?.headword]).toEqual(['гу́ля 1', 'гу́ля 2']);
    expect(first?.flags[0]).toEqual({
      kind: 'homonym',
      message: 'One of the homonyms: гу́ля 1 — Ґуля на лобі.',
    });
    expect(second?.flags[0]).toEqual({
      kind: 'homonym',
      message: 'One of the homonyms: гу́ля 2 — (no Definition)',
    });
    expect(second?.summary.definition).toBe('');
  });

  it('flags a headword the dictionary spells otherwise', async () => {
    const { result } = run({ lemmaList: 'ґудзь language-speech 3\n' });
    const [draft] = reportOf(await result).lemmas[0]?.drafts ?? [];

    expect(draft?.flags).toEqual([
      { kind: 'spelling-differs', message: 'The dictionary spells the headword гудзь' },
    ]);
  });

  it('leaves out of the draft every list the sources leave empty', async () => {
    const { result, runOptions } = run({ lemmaList: 'гузир ? 3\n' });
    const [draft] = reportOf(await result).lemmas[0]?.drafts ?? [];
    const file = draftFile(runOptions.outDir, draft?.file ?? '');

    expect(Object.keys(file).sort()).toEqual(
      ['gender', 'id', 'lemma', 'partOfSpeech', 'rarity', 'sources'].sort(),
    );
  });

  it('flags a plural-only noun', async () => {
    const { result } = run({ lemmaList: 'ночви language-speech 3\n' });
    const [draft] = reportOf(await result).lemmas[0]?.drafts ?? [];

    expect(draft?.flags).toContainEqual({ kind: 'plural-only', message: 'A plural-only noun' });
  });
});
