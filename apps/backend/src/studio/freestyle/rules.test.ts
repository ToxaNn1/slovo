import { GenerationRequestSchema, ScenarioSchema, type Scenario } from '@slovo/contracts/studio';
import { describe, expect, it } from 'vitest';

import { repairOf, reworkable, scenarioOf } from './rules';

const WORD_ID = '00000000-0000-4000-8000-000000000001';

const SCENARIO = ScenarioSchema.parse({
  title: 'Пращур',
  format: 'guess',
  why: '',
  check: '',
  scenes: [{ text: 'Хто такий пращур?', sub: '', options: [], dur: 3 }],
  caption: 'Підпис',
  hashtags: [],
  emoji: [],
});

const wordRequest = GenerationRequestSchema.parse({
  subject: { kind: 'word', wordId: WORD_ID, lemma: 'пращур' },
});

function generation(
  change: Partial<{ status: string; request: typeof wordRequest; scenarios: Scenario[] }> = {},
) {
  return { status: 'ready', request: wordRequest, scenarios: [SCENARIO], ...change };
}

describe("a Scenario's video", () => {
  it("is made from a ready word Generation's Scenario at the index", () => {
    expect(scenarioOf(generation(), 0)).toEqual({
      request: wordRequest,
      lemma: 'пращур',
      wordId: WORD_ID,
      scenario: SCENARIO,
    });
  });

  it('is not made from a Generation that is missing or not ready', () => {
    expect(scenarioOf(undefined, 0)).toBeUndefined();
    expect(scenarioOf(generation({ status: 'generating' }), 0)).toBeUndefined();
    expect(scenarioOf(generation({ status: 'failed' }), 0)).toBeUndefined();
  });

  it('is not made from a Generation of an idea', () => {
    const request = GenerationRequestSchema.parse({
      subject: { kind: 'idea', text: 'Про предків' },
    });
    expect(scenarioOf(generation({ request }), 0)).toBeUndefined();
  });

  it('is not made for an index with no Scenario', () => {
    expect(scenarioOf(generation(), 1)).toBeUndefined();
    expect(scenarioOf(generation(), -1)).toBeUndefined();
    expect(scenarioOf(generation(), 0.5)).toBeUndefined();
  });
});

describe('a rewrite or a repair', () => {
  const ready = { status: 'ready', version: 2, repaired: false };

  it('takes only a ready video', () => {
    expect(reworkable(ready)).toBe(true);
    expect(reworkable(undefined)).toBe(false);
    expect(reworkable({ ...ready, status: 'generating' })).toBe(false);
    expect(reworkable({ ...ready, status: 'failed' })).toBe(false);
  });

  it('repairs a ready video once, for the version the Player ran', () => {
    expect(repairOf(ready, 2)).toEqual({ kind: 'repair', found: ready });
  });

  it('spends the repair on a video repaired before or a version the Player did not run', () => {
    expect(repairOf({ ...ready, repaired: true }, 2)).toEqual({ kind: 'spent' });
    expect(repairOf(ready, 1)).toEqual({ kind: 'spent' });
  });

  it('finds nothing to repair in a video that is missing or not ready', () => {
    expect(repairOf(undefined, 1)).toEqual({ kind: 'missing' });
    expect(repairOf({ ...ready, status: 'generating' }, 2)).toEqual({ kind: 'missing' });
  });
});
