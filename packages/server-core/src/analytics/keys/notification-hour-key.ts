import { ANALYTICS_PROPERTY } from '@slovo/contracts';

import { joined, joinedInHogQl, KEY_SEPARATOR } from './composite-key';

/** The Notification times a reader sets, each sent as the setting `notificationTime.<slot>`. */
export const NOTIFICATION_SLOTS = ['word', 'reminder'] as const;

export type NotificationSlot = (typeof NOTIFICATION_SLOTS)[number];

/** How the Core names the setting of a slot's Notification time. */
const SLOT_SETTING = 'notificationTime.';

/** A Notification time's slot and the hour it was set to, 0 to 23: `word 9`. */
export interface NotificationHourKey {
  readonly slot: NotificationSlot;
  readonly hour: number;
}

const isSlot = (slot: string): slot is NotificationSlot =>
  NOTIFICATION_SLOTS.some((known) => known === slot);

export const notificationHourKey = {
  /** The settings of the slots, for the HogQL to read only theirs. */
  settings: NOTIFICATION_SLOTS.map((slot) => `${SLOT_SETTING}${slot}`),
  /** The HogQL of the key, of a `settingChanged` event of a slot's setting. */
  hogQl: (): string =>
    joinedInHogQl(
      `replaceOne(toString(properties.${ANALYTICS_PROPERTY.setting}), '${SLOT_SETTING}', '')`,
      `toString(properties.${ANALYTICS_PROPERTY.value})`,
    ),
  encode: ({ slot, hour }: NotificationHourKey): string => joined(slot, String(hour)),
  /** The slot and hour of a key; none for another slot or no hour of the day. */
  parse(key: string): NotificationHourKey | undefined {
    const [slot = '', hour] = key.split(KEY_SEPARATOR);
    const at = Number(hour);
    if (!isSlot(slot) || !Number.isInteger(at) || at < 0 || at > 23) return undefined;
    return { slot, hour: at };
  },
};
