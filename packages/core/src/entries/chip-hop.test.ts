import { describe, expect, it } from 'vitest';

import { chipHop, type WordChipKind } from '../index';

/** A card at rest for a second, seen by a reader who opened no Word Chip yet. */
const rested = {
  chips: ['category', 'synonym'] as readonly WordChipKind[],
  last: undefined,
  opened: 0,
  restedMs: 1000,
  busy: false,
  hoppedThisVisit: false,
  reduceMotion: false,
  roll: 0.99,
};

describe('chipHop', () => {
  it('waits out what is left of a second of rest', () => {
    expect(chipHop({ ...rested, restedMs: 0 })).toEqual({ kind: 'wait', ms: 1000 });
    expect(chipHop({ ...rested, restedMs: 999 })).toEqual({ kind: 'wait', ms: 1 });
    expect(chipHop(rested)).toEqual({ kind: 'hop', chip: 'category' });
  });

  it('waits a whole second again while the card is busy', () => {
    expect(chipHop({ ...rested, restedMs: 5000, busy: true })).toEqual({ kind: 'wait', ms: 1000 });
  });

  it('hops one chip of five, the dialectal label first', () => {
    const chips = ['partOfSpeech', 'synonym', 'category', 'archaic', 'dialectal'] as const;

    expect(chipHop({ ...rested, chips })).toEqual({ kind: 'hop', chip: 'dialectal' });
    expect(chipHop({ ...rested, chips, last: 'dialectal', hoppedThisVisit: true })).toEqual({
      kind: 'none',
    });
  });

  it.each([
    [['synonym', 'category', 'archaic'], 'archaic'],
    [['synonym', 'category'], 'category'],
    [['partOfSpeech', 'synonym'], 'synonym'],
  ] as const)('of %j hops %s', (chips, chip) => {
    expect(chipHop({ ...rested, chips })).toEqual({ kind: 'hop', chip });
  });

  it('never hops the part of speech, a bookish or a colloquial label', () => {
    const chips = ['partOfSpeech', 'bookish', 'colloquial'] as const;

    expect(chipHop({ ...rested, chips })).toEqual({ kind: 'none' });
    expect(chipHop({ ...rested, chips, restedMs: 0 })).toEqual({ kind: 'none' });
  });

  it('passes over the kind that hopped last while another can hop', () => {
    expect(chipHop({ ...rested, last: 'category' })).toEqual({ kind: 'hop', chip: 'synonym' });
    expect(chipHop({ ...rested, last: 'synonym' })).toEqual({ kind: 'hop', chip: 'category' });
    expect(chipHop({ ...rested, chips: ['partOfSpeech', 'category'], last: 'category' })).toEqual({
      kind: 'hop',
      chip: 'category',
    });
  });

  it('hops on one card in five after three opened chips', () => {
    expect(chipHop({ ...rested, opened: 2, roll: 0.2 })).toMatchObject({ kind: 'hop' });
    expect(chipHop({ ...rested, opened: 3, roll: 0.2 })).toEqual({ kind: 'none' });
    expect(chipHop({ ...rested, opened: 3, roll: 0.19 })).toMatchObject({ kind: 'hop' });
  });

  it('never hops twice in one visit', () => {
    expect(chipHop({ ...rested, hoppedThisVisit: true })).toEqual({ kind: 'none' });
  });

  it('never hops with Reduce Motion', () => {
    expect(chipHop({ ...rested, reduceMotion: true })).toEqual({ kind: 'none' });
  });
});
