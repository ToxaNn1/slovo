import { expect, test } from 'vitest';

import { formatDay, formatMoment, formatReadTime, formatWhen } from './format';

test('a moment reads in Kyiv time, whatever zone the browser is in', () => {
  // 22:30 UTC on 31 December is 00:30 on 1 January in Kyiv (UTC+2).
  const read = formatMoment('2026-12-31T22:30:00Z');
  expect(read).toContain('00:30');
  expect(read).toContain('2027');
});

test('a moment of this year reads as its day and minutes in Kyiv: «17 листопада, 19:40»', () => {
  expect(formatWhen('2026-11-17T17:40:00Z')).toBe('17 листопада, 19:40');
  expect(formatWhen('2026-12-31T22:30:00Z')).toBe('1 січня, 00:30');
});

test('a read time is its minutes on the Kyiv day of now, and its day and minutes on another', () => {
  const now = new Date('2026-11-30T21:50:00Z'); // 23:50 in Kyiv
  expect(formatReadTime('2026-11-30T09:05:00Z', now)).toBe('11:05');
  // 22:30 UTC on 29 November is 00:30 on 30 November in Kyiv: today.
  expect(formatReadTime('2026-11-29T22:30:00Z', now)).toBe('00:30');
  expect(formatReadTime('2026-11-29T21:30:00Z', now)).toBe('29 листопада, 23:30');
});

test("a day `YYYY-MM-DD` reads as the admin reads a moment's day: «5 груд. 2026 р.»", () => {
  expect(formatDay('2026-12-05')).toBe('5 груд. 2026 р.');
  expect(formatDay('2026-01-01')).toBe('1 січ. 2026 р.');
});
