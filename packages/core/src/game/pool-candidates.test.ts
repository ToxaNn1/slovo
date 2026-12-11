import { describe, expect, it } from 'vitest';

import type { Word } from '@slovo/contracts';

import { idiom, seededRandom, testEdition, word } from '../test-support';
import { poolCandidates } from './pool-candidates';

// The candidates `write-pools` offers its writer for a Distractor pool
// (ADR 0232): the Core's own order, so a pool starts from what the games
// would draw without one.

const noun = (lemma: string, overrides: Partial<Word> = {}) =>
  word(`w_${lemma}`, { lemma, gender: 'feminine', ...overrides });

const asked = noun('ранесенька', { synonyms: ['зараненька'] });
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
  const homonym = word('w_ранесенька2', { lemma: 'ранесенька' });
  const synonym = noun('зараненька');
  const gone = noun('мура', { retired: true });
  const verb = word('w_бігти', { lemma: 'бігти', partOfSpeech: 'verb' });
  const anIdiom = idiom('i_one');
  const entries = [asked, ...far, ...near, homonym, synonym, gone, verb, anIdiom];

  it('are the other live Words of its part of speech, best fits first, never a homonym or synonym', () => {
    const found = ids(candidatesOf(asked, entries));

    expect(new Set(found.slice(0, near.length))).toEqual(new Set(ids(near)));
    expect(new Set(found)).toEqual(new Set([...ids(near), ...ids(far)]));
  });

  it('come in windows: the next ones after those already offered', () => {
    const all = ids(candidatesOf(asked, entries));

    expect(ids(candidatesOf(asked, entries, { count: 3 }))).toEqual(all.slice(0, 3));
    expect(ids(candidatesOf(asked, entries, { skip: 3, count: 3 }))).toEqual(all.slice(3, 6));
    expect(candidatesOf(asked, entries, { skip: 20 })).toEqual([]);
  });
});

describe('the candidates for an Idiom', () => {
  const askedIdiom = idiom('i_asked', { idiomType: 'proverb' });
  const proverbs = ['i_p1', 'i_p2', 'i_p3'].map((id) => idiom(id, { idiomType: 'proverb' }));
  const idioms = ['i_d1', 'i_d2', 'i_d3'].map((id) => idiom(id));
  const place = idiom('i_place', { idiomType: 'placeName', etymology: 'A story.' });
  const gone = idiom('i_gone', { retired: true });
  const entries = [askedIdiom, ...idioms, ...proverbs, place, gone, ...near];

  it('are the other live Idioms that play, of its own Idiom Type first', () => {
    const found = ids(candidatesOf(askedIdiom, entries));

    expect(new Set(found.slice(0, proverbs.length))).toEqual(new Set(ids(proverbs)));
    expect(new Set(found)).toEqual(new Set([...ids(proverbs), ...ids(idioms)]));
  });
});
