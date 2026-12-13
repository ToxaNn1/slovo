import { describe, expect, it } from 'vitest';

import type { Word } from '@slovo/contracts';

import { idiom, seededRandom, testEdition, word } from '../test-support';
import { poolCandidates } from './pool-candidates';

// The candidates `write-pools` offers its writer for a Distractor pool
// (ADR 0232): the Core's own order, so a pool starts from what the games
// would draw without one.

const noun = (lemma: string, overrides: Partial<Word> = {}) =>
  word(`w_${lemma}`, { lemma, gender: 'feminine', ...overrides });

const asked = noun('кура', { synonyms: ['пава'] });
const near = ['бура', 'гура', 'дура', 'жура'].map((lemma) => noun(lemma));
const far = ['вітер', 'пісок', 'обрій', 'камінь'].map((lemma) =>
  noun(lemma, { gender: 'masculine' }),
);
const ids = (entries: readonly { id: string }[]) => entries.map(({ id }) => id);

const candidatesOf = (
  entry: Parameters<typeof poolCandidates>[0]['asked'],
  entries: Parameters<typeof poolCandidates>[0]['entries'],
  window: { skip?: number; count?: number } = {},
) =>
  poolCandidates({
    asked: entry,
    entries,
    edition: testEdition(),
    random: seededRandom(5),
    skip: window.skip ?? 0,
    count: window.count ?? 20,
  });

describe('the candidates for a Word', () => {
  const homonym = word('w_кура2', { lemma: 'кура' });
  const synonym = noun('пава');
  const gone = noun('мура', { retired: true });
  const verb = word('w_бігти', { lemma: 'бігти', partOfSpeech: 'verb' });
  const anIdiom = idiom('i_one');
  const entries = [asked, ...far, ...near, homonym, synonym, gone, verb, anIdiom];

  it('are the other live Words of its part of speech, best fits first, never a homonym or synonym', () => {
    const found = ids(candidatesOf(asked, entries));

    expect(new Set(found.slice(0, near.length))).toEqual(new Set(ids(near)));
    expect(new Set(found)).toEqual(new Set([...ids(near), ...ids(far)]));
  });

  it('never offer a Word kept out of the games (ADR 0232)', () => {
    const [keptOut, ...rest] = near;
    if (keptOut === undefined) throw new Error('No near Word');
    const found = ids(candidatesOf(asked, [asked, { ...keptOut, outOfGame: true }, ...rest]));

    expect(found).toEqual(expect.arrayContaining(ids(rest)));
    expect(found).not.toContain(keptOut.id);
  });

  it('come in windows: the next ones after those already offered', () => {
    const all = ids(candidatesOf(asked, entries));

    expect(ids(candidatesOf(asked, entries, { count: 3 }))).toEqual(all.slice(0, 3));
    expect(ids(candidatesOf(asked, entries, { skip: 3, count: 3 }))).toEqual(all.slice(3, 6));
    expect(candidatesOf(asked, entries, { skip: 20 })).toEqual([]);
  });
});

describe('the candidates for an Idiom', () => {
  const senses: Record<string, string> = {
    i_asked: 'Of a quiet morning.',
    i_p1: 'To lose all hope.',
    i_p2: 'Never in a lifetime.',
    i_p3: 'A man of few words.',
    i_d1: 'Very far from home.',
    i_d2: 'To laugh at nothing.',
    i_d3: 'In a great hurry.',
  };
  const meaning = (id: string) => ({ primaryDefinition: senses[id] ?? 'A meaning.' });
  const askedIdiom = idiom('i_asked', { idiomType: 'proverb', ...meaning('i_asked') });
  const proverbs = ['i_p1', 'i_p2', 'i_p3'].map((id) =>
    idiom(id, { idiomType: 'proverb', ...meaning(id) }),
  );
  const idioms = ['i_d1', 'i_d2', 'i_d3'].map((id) => idiom(id, meaning(id)));
  const place = idiom('i_place', { idiomType: 'placeName', etymology: 'A story.' });
  const gone = idiom('i_gone', { retired: true });
  const entries = [askedIdiom, ...idioms, ...proverbs, place, gone, ...near];

  it('are the other live Idioms that play, of its own Idiom Type first', () => {
    const found = ids(candidatesOf(askedIdiom, entries));

    expect(new Set(found.slice(0, proverbs.length))).toEqual(new Set(ids(proverbs)));
    expect(new Set(found)).toEqual(new Set([...ids(proverbs), ...ids(idioms)]));
  });
});

// The rules of form (the Distractor algorithm, step 4): a candidate that would
// stand out by its form beside the answer is never offered, so the writer never
// keeps what a Round would give away or leave out.
describe('the candidates leave out a Word that stands out by its form', () => {
  const kept = noun('мара');

  const offered = (other: Word) =>
    ids(candidatesOf(asked, [asked, kept, other])).includes(other.id);

  it('keeps a Word of a like form', () => {
    expect(offered(noun('фара'))).toBe(true);
  });

  it("leaves out one whose Definition ends otherwise than the answer's", () => {
    expect(offered(noun('фара', { primaryDefinition: 'The meaning of фара' }))).toBe(false);
  });

  it('leaves out one whose Lemma is more than twice as long or half as short', () => {
    expect(offered(noun('вісімка'))).toBe(true);
    expect(offered(noun('перекладина'))).toBe(false);
    expect(
      ids(candidatesOf(noun('перекладина'), [noun('перекладина'), noun('ріка'), noun('лопатка')])),
    ).toEqual(['w_лопатка']);
  });

  it('leaves out one whose Definition gives the answer away by its length', () => {
    const long = `The meaning of фара, ${'a long and winding explanation '.repeat(4)}.`;

    expect(offered(noun('фара', { primaryDefinition: long }))).toBe(false);
  });

  it("leaves out one of the answer's root, one like it, and one whose Definition holds it", () => {
    const alone = (one: Word, other: Word) =>
      candidatesOf(one, [one, other, noun('ласка')]).length === 2;

    expect(offered(noun('мураха'))).toBe(true);
    expect(
      alone(noun('кобзар'), noun('кобзарство', { primaryDefinition: 'A craft of old singers.' })),
    ).toBe(false);
    expect(alone(noun('відсіля'), noun('відтіля'))).toBe(false);
    expect(offered(noun('фара', { primaryDefinition: 'Like a кура, but not one.' }))).toBe(false);
  });
});

describe('the candidates leave out an Idiom that stands out by its form', () => {
  const askedIdiom = idiom('i_asked', { primaryDefinition: 'To do a thing in vain.' });
  const offered = (primaryDefinition: string) =>
    candidatesOf(askedIdiom, [askedIdiom, idiom('i_other', { primaryDefinition })]).length === 1;

  it('keeps one of a like form', () => {
    expect(offered('To work hard all day.')).toBe(true);
  });

  it("leaves out one whose meaning ends otherwise, stands out by its length or reads as the answer's", () => {
    expect(offered('To work hard all day')).toBe(false);
    expect(offered(`To work hard, ${'all day long and through the night '.repeat(4)}.`)).toBe(
      false,
    );
    expect(offered('To do a thing in vain!')).toBe(false);
  });
});
