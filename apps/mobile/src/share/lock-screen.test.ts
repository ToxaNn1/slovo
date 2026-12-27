import { describe, expect, it } from 'vitest';

import { lockScreenTexts } from './lock-screen';

describe('lockScreenTexts', () => {
  it("says the reader's own day and time in the Edition's language", () => {
    // Sunday evening in UTC is already Monday in Kyiv.
    const clock = { now: () => new Date('2026-12-27T22:05:00Z'), timeZone: () => 'Europe/Kyiv' };

    expect(lockScreenTexts(clock, 'uk')).toEqual({ date: 'понеділок, 28 грудня', time: '00:05' });
  });
});
