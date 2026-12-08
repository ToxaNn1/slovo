import { ANALYTICS_PROPERTY } from '@slovo/contracts';

import { headOf, joined, joinedInHogQl } from './composite-key';

/** A setting of a `settingChanged` event and the value it was changed to: `theme dark`. */
export interface SettingKey {
  readonly setting: string;
  readonly value: string;
}

export const settingKey = {
  /** The HogQL of the key, of a `settingChanged` event. */
  hogQl: (): string =>
    joinedInHogQl(
      `toString(properties.${ANALYTICS_PROPERTY.setting})`,
      `toString(properties.${ANALYTICS_PROPERTY.value})`,
    ),
  encode: ({ setting, value }: SettingKey): string => joined(setting, value),
  /** The setting and value of a key; none for a key without a setting before its value. */
  parse(key: string): SettingKey | undefined {
    const { head, rest } = headOf(key);
    return head === '' || rest === undefined ? undefined : { setting: head, value: rest };
  },
};
