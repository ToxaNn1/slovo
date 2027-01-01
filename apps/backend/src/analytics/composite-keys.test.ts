import { describe, expect, it } from 'vitest';

import {
  markKey,
  notificationHourKey,
  propertiesInHogQl,
  retentionKey,
  settingKey,
} from '@slovo/server-core';

/**
 * Each composite key's HogQL and its parser agree: the key `concat` builds of
 * the parts is the key the parser reads the same parts from.
 */
describe('composite keys', () => {
  it('reads back the mark and the value of the Entry, an empty value included', () => {
    expect(markKey.hogQl('rarity')).toBe(
      "concat(event, ' ', coalesce(toString(properties.rarity), ''))",
    );
    for (const key of [
      { mark: 'known', of: '3' },
      { mark: 'unknown', of: '' },
      { mark: 'known', of: 'idiom' },
    ] as const) {
      expect(markKey.parse(markKey.encode(key))).toEqual(key);
    }
    expect(markKey.parse('seen 3')).toBeUndefined();
  });

  it('reads back the first-Visit week and the day after it', () => {
    expect(retentionKey.hogQl('first', 'after')).toBe(
      "concat(toString(toStartOfWeek(first, 1)), ' ', toString(after))",
    );
    for (const day of [0, 1, 7, 30] as const) {
      const key = { week: '2026-01-05', day };
      expect(retentionKey.parse(retentionKey.encode(key))).toEqual(key);
    }
    expect(retentionKey.parse('2026-01-05 2')).toBeUndefined();
    expect(retentionKey.parse('week 1')).toBeUndefined();
  });

  it('reads back the setting and its value, a value with a space included', () => {
    expect(propertiesInHogQl(settingKey.properties)).toBe(
      "concat(toString(properties.setting), ' ', toString(properties.value))",
    );
    for (const key of [
      { setting: 'theme', value: 'dark' },
      { setting: 'narratorVoice', value: 'uk voice two' },
      { setting: 'sounds', value: '' },
    ]) {
      expect(settingKey.parse(settingKey.encode(key))).toEqual(key);
    }
    expect(settingKey.parse('theme')).toBeUndefined();
    expect(settingKey.parse(' dark')).toBeUndefined();
  });

  it('reads back the slot and the hour of a Notification time', () => {
    expect(notificationHourKey.hogQl()).toBe(
      "concat(replaceOne(toString(properties.setting), 'notificationTime.', ''), ' ', toString(properties.value))",
    );
    expect(notificationHourKey.settings).toEqual([
      'notificationTime.word',
      'notificationTime.reminder',
    ]);
    for (const key of [
      { slot: 'word', hour: 0 },
      { slot: 'reminder', hour: 23 },
    ] as const) {
      expect(notificationHourKey.parse(notificationHourKey.encode(key))).toEqual(key);
    }
    expect(notificationHourKey.parse('evening 9')).toBeUndefined();
    expect(notificationHourKey.parse('word 24')).toBeUndefined();
  });
});
