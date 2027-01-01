import { describe, expect, it } from 'vitest';

import { correction, seededRandom, testComparison, testEdition, word } from '../test-support';
import type { RoundInput } from './game-mode';
import { survivalMode } from './survival-mode';
import { timedMode } from './timed-mode';

const words = Array.from({ length: 8 }, (_, index) => word(`w_word${String(index)}`));
const [answer] = words;

describe.each([timedMode, survivalMode])('a Round of a Word in $id', (mode) => {
  it('is a Definition pick at a late Round, and never has the Entries after it worked out', () => {
    let read = 0;
    const input: RoundInput = {
      answer: answer ?? correction('c_none'),
      eligible: words,
      get next() {
        read += 1;
        return [];
      },
      get weakNext() {
        read += 1;
        return new Set<string>();
      },
      upTo: 1,
      round: 12,
      random: seededRandom(1),
      edition: testEdition(),
      comparison: testComparison,
    };

    expect(mode.buildRound(input)).toMatchObject({
      form: 'pick',
      prompt: answer?.primaryDefinition,
    });
    expect(read).toBe(0);
  });
});
