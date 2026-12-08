import { ANALYTICS_EVENT, type AnalyticsPropertyName } from '@slovo/contracts';

import { headOf, joined, joinedInHogQl } from './composite-key';

/** A Known or Unknown mark and the value of a property of the Entry marked: `known 3`. */
export interface MarkKey {
  readonly mark: typeof ANALYTICS_EVENT.known | typeof ANALYTICS_EVENT.unknown;
  /** The property's value; empty for an Entry without it. */
  readonly of: string;
}

export const markKey = {
  /** The HogQL of the key, of the `known` and `unknown` events by a property of the Entry. */
  hogQl: (property: AnalyticsPropertyName): string =>
    joinedInHogQl('event', `coalesce(toString(properties.${property}), '')`),
  encode: ({ mark, of }: MarkKey): string => joined(mark, of),
  /** The mark and value of a key; none for a key of another event. */
  parse(key: string): MarkKey | undefined {
    const { head, rest } = headOf(key);
    if (head !== ANALYTICS_EVENT.known && head !== ANALYTICS_EVENT.unknown) return undefined;
    return { mark: head, of: rest ?? '' };
  },
};
