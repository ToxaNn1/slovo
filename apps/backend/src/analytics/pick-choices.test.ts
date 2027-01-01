import { describe, expect, it } from 'vitest';

import {
  distractorVerdict,
  pickChoiceKey,
  pickChoicesOf,
  pickModeKey,
  pickOptionKey,
  propertiesInHogQl,
} from '@slovo/server-core';

/** A wrong option's tally: everything fine unless a test says otherwise. */
const tally = (
  overrides: Partial<{ rounds: number; shows: number; picks: number; rightPicks: number }>,
) => ({ rounds: 100, shows: 100, picks: 20, rightPicks: 60, ...overrides });

describe('the verdict on a Distractor from the players’ choices', () => {
  it('calls a Distractor picked more often than the right option likely right from 20 shows of the Round, never at 19', () => {
    expect(distractorVerdict(tally({ rounds: 20, shows: 20, picks: 9, rightPicks: 8 }))).toBe(
      'likelyRight',
    );
    expect(distractorVerdict(tally({ rounds: 19, shows: 19, picks: 9, rightPicks: 8 }))).toBe(
      'fine',
    );
  });

  it('does not call a Distractor picked as often as the right option likely right', () => {
    expect(distractorVerdict(tally({ rounds: 40, shows: 40, picks: 15, rightPicks: 15 }))).toBe(
      'fine',
    );
  });

  it('calls a Distractor picked in under 5 % of at least 50 shows not working, never at 5 % or at 49 shows', () => {
    expect(distractorVerdict(tally({ shows: 1000, picks: 49 }))).toBe('notWorking');
    expect(distractorVerdict(tally({ shows: 1000, picks: 50 }))).toBe('fine');
    expect(distractorVerdict(tally({ shows: 50, picks: 2 }))).toBe('notWorking');
    expect(distractorVerdict(tally({ shows: 49, picks: 0 }))).toBe('fine');
  });

  it('calls a Distractor nobody picked in 50 shows not working', () => {
    expect(distractorVerdict(tally({ shows: 50, picks: 0 }))).toBe('notWorking');
  });
});

describe('the pick Rounds’ choices read from `pickAnswered`', () => {
  it('totals each mode’s Rounds and the share answered right, the most played first', () => {
    const { modes } = pickChoicesOf({
      shows: [],
      choices: [],
      rounds: [
        { key: pickModeKey.encode({ mode: 'origin', right: true }), count: 3 },
        { key: pickModeKey.encode({ mode: 'guess-word', right: true }), count: 30 },
        { key: pickModeKey.encode({ mode: 'guess-word', right: false }), count: 10 },
        { key: pickModeKey.encode({ mode: 'origin', right: false }), count: 1 },
      ],
    });

    expect(modes).toEqual([
      { mode: 'guess-word', rounds: 40, rightPercent: 75 },
      { mode: 'origin', rounds: 4, rightPercent: 75 },
    ]);
  });

  it('lists a Distractor picked more often than the right option, with the Round’s shows and the right option’s picks', () => {
    const round = { editionId: 'uk', mode: 'guess-word', entryId: 'w_a' };
    const { likelyRight, notWorking } = pickChoicesOf({
      shows: [
        { key: pickOptionKey.encode({ ...round, option: 'w_a' }), count: 25 },
        { key: pickOptionKey.encode({ ...round, option: 'w_b' }), count: 25 },
        { key: pickOptionKey.encode({ ...round, option: 'w_c' }), count: 25 },
      ],
      choices: [
        { key: pickChoiceKey.encode({ ...round, right: true, chosen: 'w_a' }), count: 10 },
        { key: pickChoiceKey.encode({ ...round, right: false, chosen: 'w_b' }), count: 12 },
        { key: pickChoiceKey.encode({ ...round, right: false, chosen: 'w_c' }), count: 3 },
      ],
      rounds: [],
    });

    expect(likelyRight).toEqual([
      { ...round, option: 'w_b', rounds: 25, shows: 25, picks: 12, rightPicks: 10 },
    ]);
    expect(notWorking).toEqual([]);
  });

  it('lists a Distractor rarely picked as not working, never the right option even when nobody picked it', () => {
    const round = { editionId: 'uk', mode: 'origin', entryId: 'w_a' };
    const { notWorking } = pickChoicesOf({
      shows: [
        // The asked Entry's id is the right option of most modes.
        { key: pickOptionKey.encode({ ...round, entryId: 'w_x', option: 'w_x' }), count: 60 },
        { key: pickOptionKey.encode({ ...round, option: 'la' }), count: 60 },
        { key: pickOptionKey.encode({ ...round, option: 'fr' }), count: 60 },
        { key: pickOptionKey.encode({ ...round, option: 'de' }), count: 60 },
      ],
      choices: [
        { key: pickChoiceKey.encode({ ...round, right: true, chosen: 'la' }), count: 40 },
        { key: pickChoiceKey.encode({ ...round, right: false, chosen: 'fr' }), count: 18 },
        { key: pickChoiceKey.encode({ ...round, right: false, chosen: 'de' }), count: 2 },
      ],
      rounds: [],
    });

    expect(notWorking).toEqual([
      { ...round, option: 'de', rounds: 60, shows: 60, picks: 2, rightPicks: 40 },
    ]);
  });

  it('drops a row whose key is not of its kind', () => {
    const answer = pickChoicesOf({
      shows: [{ key: 'uk guess-word', count: 80 }],
      choices: [{ key: 'uk guess-word w_a maybe w_b', count: 50 }],
      rounds: [{ key: 'guess-word', count: 5 }],
    });

    expect(answer).toEqual({ modes: [], likelyRight: [], notWorking: [] });
  });
});

describe('the pick keys', () => {
  it('reads back each key’s parts', () => {
    const option = { editionId: 'uk', mode: 'guess-word', entryId: 'w_a', option: 'own-1' };
    expect(pickOptionKey.parse(pickOptionKey.encode(option))).toEqual(option);
    const choice = {
      editionId: 'uk',
      mode: 'due-quiz',
      entryId: 'w_a',
      right: false,
      chosen: 'w_b',
    };
    expect(pickChoiceKey.parse(pickChoiceKey.encode(choice))).toEqual(choice);
    const mode = { mode: 'yesterday-quiz', right: true };
    expect(pickModeKey.parse(pickModeKey.encode(mode))).toEqual(mode);
  });

  it('builds each key in HogQL the way it is read back', () => {
    expect(pickOptionKey.hogQl('option')).toBe(
      "concat(toString(properties.edition), ' ', toString(properties.mode), ' ', toString(properties.entryId), ' ', option)",
    );
    expect(propertiesInHogQl(pickChoiceKey.properties)).toBe(
      "concat(toString(properties.edition), ' ', toString(properties.mode), ' ', toString(properties.entryId), ' ', toString(properties.right), ' ', toString(properties.chosen))",
    );
    expect(propertiesInHogQl(pickModeKey.properties)).toBe(
      "concat(toString(properties.mode), ' ', toString(properties.right))",
    );
  });
});
