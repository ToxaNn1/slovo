import { describe, expect, it } from 'vitest';

import { dateParts } from './dates';

const dates = {
  months: [
    'січня',
    'лютого',
    'березня',
    'квітня',
    'травня',
    'червня',
    'липня',
    'серпня',
    'вересня',
    'жовтня',
    'листопада',
    'грудня',
  ],
  weekdays: ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'нд'],
};

describe('dateParts', () => {
  it('writes the month by name where the text has room', () => {
    expect(dateParts(dates, { day: 26, month: 11 }, 'full')).toEqual({
      day: '26',
      month: 'листопада',
      year: '',
    });
  });

  it('writes two digits each where space is tight', () => {
    expect(dateParts(dates, { day: 3, month: 4 }, 'tight')).toEqual({
      day: '03',
      month: '04',
      year: '',
    });
  });

  it('gives the year when the date has one', () => {
    expect(dateParts(dates, { day: 1, month: 1, year: 2025 }, 'full').year).toBe('2025');
  });
});
