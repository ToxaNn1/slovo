import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { WordSchema } from '@slovo/contracts';
import { inEffectWithoutRules, loadShippedEdition } from '@slovo/core';
import { EDITIONS_DIR, openEditionWithSnapshot } from '@slovo/language-pack/edition';
import { ukrainianSnapshot } from '@slovo/language-pack/test-support';
import { PoliteClient, type FormSuggestion } from '@slovo/sourcing';

import { gate, readGateReport, type GateReport } from './gate';

const seedSnapshot = ukrainianSnapshot();
const ukrainian = openEditionWithSnapshot(EDITIONS_DIR, 'uk', seedSnapshot);
const EDITION = inEffectWithoutRules(
  loadShippedEdition(JSON.parse(readFileSync(ukrainian.path('config'), 'utf8'))),
);
const TODAY = new Date('2026-12-10T12:00:00Z');

const GOROH = 'https://goroh.pp.ua/Тлумачення/';
const SUM = 'Тлумачний словник української мови в 11 томах';
const LANGUAGE_MODEL = 'Велика мовна модель: GPT';

/** A goroh page with one article block per [dictionary, text]. */
function gorohPage(...blocks: [string, string][]): string {
  const articles = blocks.map(
    ([dictionary, text]) =>
      `<div class="article-block"><h2><span class="uppercase">слово</span></h2>` +
      `<div class="article-body">${text}</div><div class="source-info">${dictionary}</div></div>`,
  );
  return `<html><body>${articles.join('\n')}</body></html>`;
}

/** A Word as the rewrite leaves it: own Definition, own source. */
function word(id: string, lemma: string, primaryDefinition: string, more = {}) {
  return {
    id,
    lemma,
    stress: [1],
    partOfSpeech: 'noun',
    gender: 'masculine',
    primaryDefinition,
    categoryId: 'household-crafts',
    rarity: 3,
    examples: [
      { text: 'Біля кузні лежало старе залізо.', author: 'І. Франко' },
      { text: `Майстер довго говорив про ${lemma}.` },
    ],
    sources: [{ title: 'Власна лексикографічна редакція' }],
    ...more,
  };
}

/** The live Words every rewritten run is gated against. */
const LIVE = [
  word('w_live01', 'якір', 'Важкий гак на ланцюзі, що тримає судно на одному місці.'),
  word('w_live02', 'бакен', 'Плавучий знак на воді, що показує безпечний шлях суднам.'),
  word('w_live03', 'штурвал', 'Колесо з руків’ями, яким стерновий повертає кермо судна.'),
  word('w_live04', 'кабестан', 'Лебідка з вертикальним валом, якою на судні тягнуть якір.'),
  word('w_live05', 'трюм', 'Нижнє приміщення судна, де возять вантаж через море.'),
  word('w_live06', 'шкот', 'Снасть, якою тягнуть нижній кут вітрила до вітру.'),
  word('w_live08', 'весло', 'Довга жердина з лопаттю, якою гребуть, щоб рухати човен.', {
    gender: 'neuter',
  }),
  word('w_live09', 'кермо', 'Пристрій на кормі, яким повертають судно в потрібний бік.', {
    gender: 'neuter',
  }),
  word('w_live07', 'гартувати', 'Робити метал міцнішим, нагріваючи і швидко охолоджуючи його.', {
    partOfSpeech: 'verb',
    gender: undefined,
    aspect: 'imperfective',
  }),
];

const DICTIONARY: Readonly<Record<string, FormSuggestion>> = {
  кувати: { aspect: 'imperfective' },
  обценьки: { pluralOnly: true },
  лещата: { doubt: 'The dictionary reads it as plural-only and as having a singular' },
  клепати: { aspect: 'imperfective' },
};
const suggest = ({ lemma }: { lemma: string }) => DICTIONARY[lemma] ?? {};

let workDir: string;
let drafts: string;
let out: string;

beforeEach(() => {
  workDir = mkdtempSync(join(tmpdir(), 'slovo-gate-'));
  drafts = join(workDir, 'drafts');
  out = join(workDir, 'gate.json');
  mkdirSync(drafts);
});

afterEach(() => {
  rmSync(workDir, { recursive: true, force: true });
});

function writeDrafts(...records: { id: string }[]) {
  for (const record of records) {
    writeFileSync(join(drafts, `${record.id}.json`), `${JSON.stringify(record, null, 2)}\n`);
  }
}

function readDraft(id: string): unknown {
  const draft: unknown = JSON.parse(readFileSync(join(drafts, `${id}.json`), 'utf8'));
  return draft;
}

/** The gate.json the run wrote, read as the model step and the conveyor read it. */
function written(): GateReport {
  return readGateReport(out);
}

/** A client of saved pages only: a page it has not got answers 404, and nothing reaches the network. */
function savedPages(pages: Record<string, { status?: number; body: string }>) {
  const asked: string[] = [];
  const client = new PoliteClient(
    (url) => {
      asked.push(url);
      const page = Object.entries(pages).find(([address]) => encodeURI(address) === url)?.[1];
      return Promise.resolve({
        status: page === undefined ? 404 : (page.status ?? 200),
        body: page?.body ?? '',
      });
    },
    { now: () => 0, sleep: () => Promise.resolve() },
    join(workDir, 'cache'),
    0,
  );
  return { client, asked };
}

function rewritten(live: readonly Record<string, unknown>[] = LIVE) {
  return gate({
    mode: 'rewritten',
    folder: drafts,
    out,
    config: ukrainian.config,
    edition: EDITION,
    snapshot: { ...seedSnapshot, words: live.map((record) => WordSchema.parse(record)) },
    suggest,
    today: TODAY,
  });
}

describe('the gate of sourced drafts', () => {
  const definition = 'Те, що кують у кузні, — з усіма подробицями «так».';
  /** A Word as `source:words` writes it, its Category left as `?`. */
  const sourced = (id: string, lemma: string, url?: string, text = definition) => ({
    id,
    lemma,
    stress: [1],
    partOfSpeech: 'noun',
    gender: 'masculine',
    primaryDefinition: text,
    rarity: 3,
    sources: [{ title: 'СУМ-11', ...(url === undefined ? {} : { url }) }],
  });

  it('passes a draft whose quote is on its page and drops the rest with the reason', async () => {
    writeDrafts(
      sourced('w_src001', 'горно', `${GOROH}горно`),
      sourced('w_src002', 'ковадло', `${GOROH}ковадло`, definition.replace('кузні', 'хаті')),
      sourced('w_src003', 'міх', `${GOROH}міх`),
      sourced('w_src004', 'зубило', `${GOROH}зубило`),
      sourced('w_src005', 'кліщі'),
    );
    const { client } = savedPages({
      [`${GOROH}горно`]: { body: gorohPage([SUM, definition]) },
      [`${GOROH}ковадло`]: { body: gorohPage([SUM, definition]) },
      [`${GOROH}міх`]: { body: gorohPage([SUM, 'Інше.'], [LANGUAGE_MODEL, definition]) },
    });

    const result = await gate({ mode: 'sourced', folder: drafts, out, client });

    expect(result.ok).toBe(true);
    const missed: unknown = expect.stringMatching(
      /^verify miss: the quote is not on the cited page: .*хаті/,
    );
    const report = written();
    expect(report.mode).toBe('sourced');
    expect(report.counts).toEqual({ pass: 1, fix: 0, drop: 4 });
    expect(report.drafts).toEqual([
      {
        file: 'w_src001.json',
        id: 'w_src001',
        lemma: 'горно',
        verdict: 'pass',
        notes: [],
        applied: [],
      },
      {
        file: 'w_src002.json',
        id: 'w_src002',
        lemma: 'ковадло',
        verdict: 'drop',
        reason: missed,
        retry: false,
        notes: [],
        applied: [],
      },
      {
        file: 'w_src003.json',
        id: 'w_src003',
        lemma: 'міх',
        verdict: 'drop',
        reason: "verify llm: only a language model's block of the page holds the quote",
        retry: false,
        notes: [],
        applied: [],
      },
      {
        file: 'w_src004.json',
        id: 'w_src004',
        lemma: 'зубило',
        verdict: 'drop',
        reason: 'verify fetch-failed: HTTP 404, retry in a later run',
        retry: true,
        notes: [],
        applied: [],
      },
      {
        file: 'w_src005.json',
        id: 'w_src005',
        lemma: 'кліщі',
        verdict: 'drop',
        reason: 'verify unverified: the first source has no page',
        retry: false,
        notes: [],
        applied: [],
      },
    ]);
  });

  it('prints one line per draft that does not pass and the counts', async () => {
    writeDrafts(sourced('w_src001', 'горно', `${GOROH}горно`), sourced('w_src005', 'кліщі'));
    const { client } = savedPages({ [`${GOROH}горно`]: { body: gorohPage([SUM, definition]) } });

    const result = await gate({ mode: 'sourced', folder: drafts, out, client });

    expect(result.ok && result.summary).toEqual([
      'drop\tw_src005.json\tкліщі\tverify unverified: the first source has no page',
      `2 drafts: 1 pass, 0 fix, 1 drop. Verdicts: ${out}`,
    ]);
  });

  it('fetches each page once through the cache across runs', async () => {
    writeDrafts(sourced('w_src001', 'горно', `${GOROH}горно`));
    const { client, asked } = savedPages({
      [`${GOROH}горно`]: { body: gorohPage([SUM, definition]) },
    });

    await gate({ mode: 'sourced', folder: drafts, out, client });
    await gate({ mode: 'sourced', folder: drafts, out, client });

    expect(asked).toHaveLength(1);
  });
});

describe('the gate of rewritten drafts', () => {
  it('passes a draft every check is happy with', async () => {
    writeDrafts(
      word('w_new001', 'ковадло', 'Залізна підставка, на якій коваль кує розпечений метал.', {
        gender: 'neuter',
      }),
    );

    const result = await rewritten();

    expect(result.ok).toBe(true);
    expect(written()).toEqual({
      mode: 'rewritten',
      counts: { pass: 1, fix: 0, drop: 0 },
      drafts: [
        {
          file: 'w_new001.json',
          id: 'w_new001',
          lemma: 'ковадло',
          verdict: 'pass',
          notes: [],
          applied: [],
        },
      ],
    });
  });

  it('sets an unambiguous aspect or plural-only in the draft file and flags the rest', async () => {
    const verb = { partOfSpeech: 'verb', gender: undefined };
    writeDrafts(
      word(
        'w_new002',
        'кувати',
        'Бити молотом по розпеченому металу, щоб надати йому форми.',
        verb,
      ),
      word('w_new003', 'обценьки', 'Невеликі кліщі, якими висмикують цвяхи з дерева чи дошки.'),
      word(
        'w_new004',
        'лещата',
        'Пристрій із двома губками, що міцно тримає деталь під час роботи.',
        {
          gender: 'plural-only',
        },
      ),
      word('w_new005', 'клепати', 'Збивати металеві частини докупи заклепками чи молотком.', {
        ...verb,
        aspect: 'perfective',
      }),
    );

    await rewritten();

    expect(readDraft('w_new002')).toHaveProperty('aspect', 'imperfective');
    expect(readDraft('w_new003')).toHaveProperty('gender', 'plural-only');
    const byId = new Map(written().drafts.map((entry) => [entry.id, entry]));
    expect(byId.get('w_new002')).toMatchObject({ applied: ['set aspect "imperfective"'] });
    expect(byId.get('w_new003')).toMatchObject({ applied: ['set gender "plural-only"'] });
    const doubt = byId.get('w_new004');
    expect(doubt?.verdict === 'fix' && doubt.flags).toContainEqual(
      expect.stringMatching(/^forms: check by hand on goroh\.pp\.ua: The dictionary reads/),
    );
    const disagreement = byId.get('w_new005');
    expect(disagreement?.verdict === 'fix' && disagreement.flags).toContainEqual(
      'forms: aspect "perfective", the dictionary says "imperfective": confirm one',
    );
    expect(readDraft('w_new005')).toHaveProperty('aspect', 'perfective');
  });

  it('flags Examples that break ADR 0146: their count, no own one, brackets, cuts, authors', async () => {
    writeDrafts(
      word('w_new011', 'ковадло', 'Залізна підставка, на якій коваль кує розпечений метал.', {
        gender: 'neuter',
        examples: [{ text: 'Ковадло [у кузні] дзвеніло..', author: 'О. Довженко' }],
      }),
    );

    await rewritten();

    const [entry] = written().drafts;
    expect(
      entry?.verdict === 'fix' && entry.flags.filter((flag) => flag.startsWith('examples: ')),
    ).toEqual([
      'examples: 1 Example(s); a Word has 2 or 3, at least one the Edition’s own without an author',
      'examples: Example 0 has an editorial bracket […]: «Ковадло [у кузні] дзвеніло..»',
      'examples: Example 0 has a «..» or «…» cut: «Ковадло [у кузні] дзвеніло..»',
      'examples: Example 0 is by О. Довженко, who died in 1956 and is not in the public domain in 2026: drop the Example (keptExamples) or write the Edition’s own',
    ]);
  });

  it('flags each refusal of the content rules', async () => {
    writeDrafts(
      word('w_new006', 'горно', 'Піч у кузні, де розпікають метал перед тим, як кувати.', {
        categoryId: 'no-such-category',
      }),
    );

    await rewritten();

    const [entry] = written().drafts;
    expect(entry).toMatchObject({ verdict: 'fix' });
    expect(entry?.verdict === 'fix' && entry.flags).toContainEqual(
      expect.stringMatching(/^check: REFUSED \S+ \(categoryId\): /),
    );
  });

  it('flags a Definition that holds the Lemma or stands out by length, with the options shown', async () => {
    writeDrafts(
      word('w_new007', 'ковадло', 'Ковадло, на якому кують: залізна підставка в кузні коваля.'),
      word('w_new008', 'горно', 'Піч.'),
    );

    await rewritten();

    const byId = new Map(written().drafts.map((entry) => [entry.id, entry]));
    const giveaway = byId.get('w_new007');
    expect(giveaway?.verdict === 'fix' && giveaway.flags).toEqual([
      expect.stringMatching(/^check: REFUSED definition-lemma \(primaryDefinition\): /),
    ]);
    const short = byId.get('w_new008');
    expect(short?.verdict === 'fix' && short.flags).toContainEqual(
      expect.stringMatching(
        /^games: the primary Definition is 4 characters, not 35–80 like the collection's, so it stands out; слово: /,
      ),
    );
  });

  it('flags a Word «Значення слова» cannot ask and one no option of «Вгадай слово» shares an ending with', async () => {
    writeDrafts(
      word('w_new009', 'плавити', 'Робити метал рідким, нагріваючи його на сильному вогні.', {
        partOfSpeech: 'verb',
        gender: undefined,
        aspect: 'imperfective',
      }),
      word('w_new010', 'кліщі', 'Знаряддя з двох ручок, яким коваль тримає розпечене залізо.'),
    );

    await rewritten(
      LIVE.filter(({ id }) => ['w_live01', 'w_live02', 'w_live03', 'w_live07'].includes(id)),
    );

    const byId = new Map(written().drafts.map((entry) => [entry.id, entry]));
    const verb = byId.get('w_new009');
    expect(verb?.verdict === 'fix' && verb.flags).toContainEqual(
      expect.stringMatching(
        /^games: «Значення слова» cannot ask it \(НЕ ПИТАЄТЬСЯ\); слово: .*; значення: НЕ ПИТАЄТЬСЯ$/,
      ),
    );
    const noun = byId.get('w_new010');
    expect(noun?.verdict === 'fix' && noun.flags).toContainEqual(
      expect.stringMatching(
        /^games: no option of «Вгадай слово» ends like «кліщі», so the form fields may be wrong; слово: /,
      ),
    );
  });

  it('drops a draft whose Lemma is live in the same part of speech and notes a homonym of another', async () => {
    writeDrafts(
      word('w_new011', 'Якір', 'Тяжкий гак, яким судно чіпляється за дно, щоб стояти на місці.'),
      word('w_new012', 'гартувати', 'Робити когось витривалим, привчаючи до труднощів і холоду.', {
        partOfSpeech: 'noun',
      }),
    );

    await rewritten();

    const byId = new Map(written().drafts.map((entry) => [entry.id, entry]));
    expect(byId.get('w_new011')).toMatchObject({
      verdict: 'drop',
      reason: 'вже є: w_live01',
      retry: false,
    });
    expect(byId.get('w_new012')?.notes).toEqual([
      'homonym of the live w_live07 (verb): added as a separate Word',
    ]);
  });

  it('gives a tool error, and writes no verdicts, on a draft that is no JSON', async () => {
    writeFileSync(join(drafts, 'w_bad001.json'), '{ not json');

    const result = await rewritten();

    expect(result).toEqual({
      ok: false,
      problems: [`${join(drafts, 'w_bad001.json')}: Unreadable or invalid JSON`],
    });
  });
});
