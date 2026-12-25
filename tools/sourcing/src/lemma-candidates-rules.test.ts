import { describe, expect, it } from 'vitest';

import {
  randomFromSeed,
  sourceLemmas,
  type LemmaOptions,
  type LemmaSourcingInput,
} from './lemma-candidates';
import { seededRandom } from './test-support';

const ALPHABET = 'а б в г ґ д е є ж з и і ї й к л м н о п р с т у ф х ц ч ш щ ь ю я'.split(' ');

/** Runs the picker over the given headword lines, every Lemma absent from wordfreq unless named. */
async function pick(
  headwords: readonly string[],
  overrides: Partial<Omit<LemmaSourcingInput, 'options'>> & { options?: LemmaOptions } = {},
  zipf: Readonly<Record<string, number>> = {},
) {
  return sourceLemmas({
    headwords: headwords.join('\n'),
    zipf: (lemma) => zipf[lemma] ?? 0,
    alphabet: ALPHABET,
    existingLemmas: [],
    excludeLists: [],
    labelled: new Set(),
    inEsum: undefined,
    sumHeadwords: undefined,
    random: seededRandom(),
    ...overrides,
    options: { pos: 'noun:1,verb:1,adj:1,adv:1', ...overrides.options },
  });
}

/** The Lemmas of the list, sorted. */
async function picked(...args: Parameters<typeof pick>): Promise<string[]> {
  const result = await pick(...args);
  if (!result.ok) throw new Error(result.errors.join('; '));
  return result.list
    .split('\n')
    .filter((line) => line !== '' && !line.startsWith('#'))
    .map((line) => line.split(' ')[0] ?? '')
    .sort();
}

async function errorsOf(options: LemmaOptions): Promise<readonly string[]> {
  const result = await pick(['мжичка\tnoun:inanim:f:v_naz'], { options });
  return result.ok ? [] : result.errors;
}

describe('sourceLemmas: which forms are Lemmas', () => {
  it('takes an adjective in its masculine nominative only, and no comparative', async () => {
    expect(
      await picked([
        'синій\tadj:m:v_naz',
        'синя\tadj:f:v_naz',
        'синього\tadj:m:v_rod',
        'синіший\tadj:m:v_naz:compc',
        'тихенько\tadv:compb',
        'тихо\tadv',
      ]),
    ).toEqual(['синій', 'тихо']);
  });

  it('takes a verb in its infinitive only and a noun in its nominative only', async () => {
    expect(
      await picked([
        'ходити\tverb:imperf:inf',
        'ходжу\tverb:imperf:pres:s:1',
        'кіт\tnoun:anim:m:v_naz',
        'кота\tnoun:anim:m:v_rod',
        'ой\tintj',
        'безтабу',
      ]),
    ).toEqual(['кіт', 'ходити']);
  });

  it('reads tags with blanks around them', async () => {
    expect(await picked(['кіт\t noun:anim:m:v_naz  '])).toEqual(['кіт']);
  });

  it('leaves out a Lemma wordfreq ranks common, and counts none of them in the pool', async () => {
    const result = await pick(
      ['вода\tnoun:inanim:f:v_naz', 'мжичка\tnoun:inanim:f:v_naz'],
      {},
      {
        вода: 4.9,
      },
    );

    expect(result.ok && result.list).not.toMatch(/вода/);
    expect(result.ok && result.pool[5].noun).toBe(1);
  });

  it('writes the list header and one line per Lemma with its evidence', async () => {
    const result = await pick(['вуй\tnoun:anim:m:v_naz:arch'], {
      labelled: new Set(['вуй']),
      sumHeadwords: new Set(['вуй']),
    });

    expect(result.ok && result.list).toBe(
      [
        '# Word candidates from source:lemmas: "?" may stay; assign the Category to the drafts source:words makes.',
        '# <lemma> <category> <rarity>  # part of speech, Zipf in wordfreq (uk), evidence',
        'вуй ? 5 # noun, Zipf 0.00, СУМ, arch, Wiktionary',
        '',
      ].join('\n'),
    );
  });
});

describe('sourceLemmas: known Lemmas', () => {
  it('leaves out the reflexive form of a known verb, and nothing that merely holds ся', async () => {
    expect(
      await picked(
        [
          'битися\tverb:imperf:inf',
          'битись\tverb:imperf:inf',
          'сяйво\tnoun:inanim:n:v_naz',
          'бистити\tverb:imperf:inf',
        ],
        { existingLemmas: ['бити', 'сяй', 'бистити'.slice(0, 2)] },
      ),
    ).toEqual(['бистити', 'сяйво']);
  });

  it('leaves out the first field of every line of an earlier list, its comments aside', async () => {
    expect(
      await picked(
        ['бабак\tnoun:anim:m:v_naz', 'кіт\tnoun:anim:m:v_naz', 'вуй\tnoun:anim:m:v_naz'],
        { excludeLists: ['# a comment кіт\nбабак# no blank before the comment\n   вуй ? 3\n\n'] },
      ),
    ).toEqual(["кіт"]);
  });
});

describe('sourceLemmas: derivatives', () => {
  it('leaves out a compound whose rest of three letters or more is a Lemma', async () => {
    const result = await pick([
      'мікробар\tnoun:inanim:m:v_naz',
      'бар\tnoun:inanim:m:v_naz',
      'мікроар\tnoun:inanim:m:v_naz',
      'ар\tnoun:inanim:m:v_naz',
    ]);

    expect(result.ok && result.derivatives).toBe(1);
    expect(result.ok && result.list).toMatch(/^мікроар /m);
  });

  it('leaves out a verbal noun whose verb is as frequent, e and i stems included', async () => {
    expect(
      await picked(
        [
          'читання\tnoun:inanim:n:v_naz',
          'читати\tverb:imperf:inf',
          'варіння\tnoun:inanim:n:v_naz',
          'варити\tverb:imperf:inf',
          'мітання\tnoun:inanim:n:v_naz',
          'мітити\tverb:imperf:inf',
          'сміяння\tnoun:inanim:n:v_naz',
          'сміятися\tverb:imperf:inf',
          'кидайка\tnoun:inanim:f:v_naz',
          'кидати\tverb:imperf:inf',
          'шиття\tnoun:inanim:n:v_naz',
          'шити\tverb:imperf:inf',
        ],
        {},
        { шити: 2, шиття: 2.2, сміятися: 3, читати: 3, варити: 3 },
      ),
    ).toEqual(['кидайка', 'кидати', 'мітання', 'мітити', 'шити', 'шиття']);
  });

  it('leaves out a noun in -ість of a known adjective', async () => {
    expect(
      await picked(
        [
          'сміливість\tnoun:inanim:f:v_naz',
          'сміливий\tadj:m:v_naz',
          'синість\tnoun:inanim:f:v_naz',
          'тихачка\tnoun:inanim:f:v_naz',
          'тихий\tadj:m:v_naz',
        ],
        { existingLemmas: ['синій'] },
        { сміливий: 3, тихий: 3 },
      ),
    ).toEqual(['тихачка']);
  });

  it('leaves out an adverb in -о of a known adjective, and a reflexive verb of a known verb', async () => {
    expect(
      await picked(
        [
          'тихо\tadv',
          'тихий\tadj:m:v_naz',
          'гаразд\tadv',
          'митися\tverb:imperf:inf',
          'мити\tverb:imperf:inf',
        ],
        {},
        { тихий: 3, мити: 3 },
      ),
    ).toEqual(['гаразд']);
  });

  it('leaves out the adjective of a place, not of a common noun or a two-letter stem', async () => {
    expect(
      await picked([
        'Ром\tnoun:inanim:m:v_naz:prop:geo',
        'ромський\tadj:m:v_naz',
        'Лиман\tnoun:inanim:m:v_naz:prop:geo',
        'лиман\tnoun:inanim:m:v_naz',
        'лиманський\tadj:m:v_naz',
        'Ус\tnoun:inanim:m:v_naz:prop:geo',
        'уський\tadj:m:v_naz',
        'Київ\tnoun:inanim:m:v_naz:prop:geo',
        'київський\tadj:m:v_naz',
        'козацький\tadj:m:v_naz',
      ]),
    ).toEqual(['козацький', 'лиман', 'лиманський', 'уський']);
  });

  it('leaves out an archaic Lemma in an old spelling of a live one', async () => {
    expect(
      await picked([
        'уля\tnoun:inanim:f:v_naz:arch',
        'гуля\tnoun:inanim:f:v_naz',
        'рах\tnoun:inanim:m:v_naz:arch',
        'грах\tnoun:inanim:m:v_naz',
        'ґуля\tnoun:inanim:f:v_naz:arch',
        'вуй\tnoun:anim:m:v_naz:arch',
        'вуй\tadv',
        'рем\tnoun:inanim:m:v_naz:arch',
        'рім\tnoun:inanim:m:v_naz:arch',
      ]),
    ).toEqual(['вуй', 'вуй', 'грах', 'гуля', 'рах', 'рем', 'рім']);
  });
});

describe('sourceLemmas: shares and the draw', () => {
  const nouns = ['бабак', 'вабак', 'габак', 'дабак', 'забак'].map(
    (lemma) => `${lemma}\tnoun:anim:m:v_naz`,
  );
  const adjectives = ['бабий', 'вабий', 'габий', 'дабий', 'забий'].map(
    (lemma) => `${lemma}\tadj:m:v_naz`,
  );

  it('splits the count by the shares, the larger remainder first', async () => {
    const lemmas = await picked([...nouns, ...adjectives], {
      options: { count: '3', pos: 'noun:1,adj:1' },
    });

    expect(lemmas.filter((lemma) => lemma.endsWith('ак'))).toHaveLength(2);
    expect(lemmas.filter((lemma) => lemma.endsWith('ий'))).toHaveLength(1);
  });

  it('gives what a full cell cannot take to the others, and names the shortfall', async () => {
    const full = await pick([nouns[0] ?? '', ...adjectives], {
      options: { count: '4', pos: 'noun:1,adj:1' },
    });
    const short = await pick([nouns[0] ?? '', adjectives[0] ?? ''], {
      options: { count: '4', pos: 'noun:3,adj:1,verb:0' },
    });

    expect(full.ok && full.list.match(/ий \?/g)).toHaveLength(3);
    expect(full.ok && full.shortfall).toBe(0);
    expect(short.ok && short.shortfall).toBe(2);
  });

  it('splits the rarities by their shares, leaving out a rarity of share 0', async () => {
    const result = await pick(
      ['бабак\tnoun:anim:m:v_naz', 'вабак\tnoun:anim:m:v_naz', 'габак\tnoun:anim:m:v_naz'],
      { options: { count: '3', rarity: '2:0,3:0,4:0,5:1' } },
      { бабак: 1.6 },
    );

    expect(result.ok && result.list).not.toMatch(/бабак/);
    expect(result.ok && result.pool[3].noun).toBe(1);
    expect(result.ok && result.shortfall).toBe(1);
  });

  it('breaks ties at random', async () => {
    const one = (random: () => number) =>
      picked(nouns.slice(0, 3), { random, options: { count: '1' } });

    expect(await one(() => 0)).toEqual(['бабак']);
    expect(await one(() => 0.99)).toEqual(['габак']);
    expect(await one(() => 0.5)).toEqual(['вабак']);
  });

  it('asks ЕСУМ about twice the count and ranks its Lemmas first', async () => {
    const asked: string[] = [];
    const lemmas = await picked(nouns, {
      random: () => 0,
      options: { count: '1' },
      inEsum: (lemma) => {
        asked.push(lemma);
        return Promise.resolve(lemma === 'вабак');
      },
    });

    expect(asked).toEqual(['бабак', 'вабак']);
    expect(lemmas).toEqual(['вабак']);
  });
});

describe('sourceLemmas: options', () => {
  it('refuses letters outside the alphabet or none, naming them', async () => {
    expect(await errorsOf({ letters: 'аqz' })).toEqual([
      `--letters takes letters of the Edition's alphabet, not "qz"`,
    ]);
    expect(await errorsOf({ letters: ', ,' })).toEqual([
      `--letters takes letters of the Edition's alphabet, not ", ,"`,
    ]);
  });

  it('takes the letters in any case, with blanks and commas between them', async () => {
    expect(
      await picked(['бабак\tnoun:anim:m:v_naz', 'кіт\tnoun:anim:m:v_naz'], {
        options: { letters: ' К, Д' },
      }),
    ).toEqual(['кіт']);
  });

  it('reads shares with blanks and a share of 0', async () => {
    expect(await errorsOf({ pos: ' noun:1 , adj:0' })).toEqual([]);
  });

  it('refuses a share that is not a name and a weight of 0 or more', async () => {
    const message = (part: string) =>
      `--pos takes <noun|verb|adj|adv>:<share>, comma-separated; "${part}" is not one`;

    expect(await errorsOf({ pos: 'noun:1,adj:-1' })).toEqual([message('adj:-1')]);
    expect(await errorsOf({ pos: 'noun:x' })).toEqual([message('noun:x')]);
    expect(await errorsOf({ pos: 'noun:1:2' })).toEqual([message('noun:1:2')]);
    expect(await errorsOf({ pos: 'thing:1' })).toEqual([message('thing:1')]);
    expect(await errorsOf({ pos: 'noun:0,adj:0' })).toEqual(['--pos needs a share above 0']);
    expect(await errorsOf({ rarity: '1:1' })).toEqual([
      '--rarity takes <2|3|4|5>:<share>, comma-separated; "1:1" is not one',
    ]);
  });

  it('names every bad option at once', async () => {
    expect(await errorsOf({ count: '0', pos: 'x:1', rarity: '2:0' })).toEqual([
      '--count must be a whole number above 0, not "0"',
      '--pos takes <noun|verb|adj|adv>:<share>, comma-separated; "x:1" is not one',
      '--rarity needs a share above 0',
    ]);
  });
});

describe('randomFromSeed', () => {
  it('draws the mulberry32 sequence of a seed, the same every time', () => {
    const draw = (seed: number) => {
      const random = randomFromSeed(seed);
      return [random(), random(), random()];
    };

    expect(draw(1)).toEqual([0.6270739405881613, 0.002735721180215478, 0.5274470399599522]);
    expect(draw(0)).toEqual([0.26642920868471265, 0.0003297457005828619, 0.2232720274478197]);
    expect(draw(-1)).toEqual([0.8964226141106337, 0.189478256739676, 0.7156526781618595]);
    expect(draw(2 ** 32 + 7)).toEqual(draw(7));
  });
});
