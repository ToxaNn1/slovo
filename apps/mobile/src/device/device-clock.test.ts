import { systemClock } from '@slovo/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { deviceClock, shiftDeviceClock } from './device-clock';

/**
 * The calendars the device reports. Typed wider than `getCalendars`, which
 * promises one at least: the device is not held to that promise.
 */
const getCalendars = vi.hoisted(() => vi.fn<() => readonly { timeZone: string | null }[]>());
vi.mock('expo-localization', () => ({ getCalendars }));

const calendars = (timeZone: string | null) => getCalendars.mockReturnValue([{ timeZone }]);

/** Each test starts an hour after the one before, so no zone read by another stands. */
let start = Date.UTC(2026, 9, 22, 9);

/** Moves the system time to `ms` after the test's start. */
const at = (ms: number) => {
  vi.setSystemTime(start + ms);
};

describe('the device clock', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    start += 60 * 60 * 1000;
    at(0);
    getCalendars.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("follows the device's time zone as it moves", () => {
    calendars('Europe/Kyiv');
    expect(deviceClock.timeZone()).toBe('Europe/Kyiv');

    calendars('Pacific/Auckland');
    at(1000);
    expect(deviceClock.timeZone()).toBe('Pacific/Auckland');
  });

  it('asks the device once for the reads of one moment, such as the rows of one render', () => {
    calendars('Europe/Kyiv');

    const zones = Array.from({ length: 500 }, () => deviceClock.timeZone());
    at(999);
    zones.push(deviceClock.timeZone());

    expect(new Set(zones)).toEqual(new Set(['Europe/Kyiv']));
    expect(getCalendars).toHaveBeenCalledTimes(1);
  });

  it('asks the device again when the clock is set back', () => {
    calendars('Europe/Kyiv');
    deviceClock.timeZone();

    calendars('Pacific/Auckland');
    at(-60 * 1000);
    expect(deviceClock.timeZone()).toBe('Pacific/Auckland');
  });

  it('falls back to the system clock when the device reports no time zone', () => {
    calendars(null);
    expect(deviceClock.timeZone()).toBe(systemClock.timeZone());
  });

  it('falls back to the system clock when the device reports no calendar', () => {
    getCalendars.mockReturnValue([]);
    expect(deviceClock.timeZone()).toBe(systemClock.timeZone());
  });

  it('tells the time as the system does', () => {
    at(12345);
    expect(deviceClock.now().getTime()).toBe(Date.now());
  });

  describe('shifted by a test state link (#1859)', () => {
    const threeDays = 3 * 24 * 60 * 60 * 1000;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    beforeEach(() => {
      warn.mockClear();
    });
    afterEach(() => {
      shiftDeviceClock(0);
    });

    it('tells the time moved by the shift, in the same time zone', () => {
      calendars('Europe/Kyiv');
      shiftDeviceClock(threeDays);

      expect(deviceClock.now().getTime()).toBe(Date.now() + threeDays);
      expect(deviceClock.timeZone()).toBe('Europe/Kyiv');
    });

    it('warns that Sync may write shifted times', () => {
      shiftDeviceClock(threeDays);

      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0]?.[0])).toContain('shifted');
      expect(JSON.stringify(warn.mock.calls[0])).toContain('Sync');
    });

    it('tells the system time again, with no warning, once the shift is taken back', () => {
      shiftDeviceClock(threeDays);
      warn.mockClear();
      shiftDeviceClock(0);

      expect(deviceClock.now().getTime()).toBe(Date.now());
      expect(warn).not.toHaveBeenCalled();
    });
  });
});
