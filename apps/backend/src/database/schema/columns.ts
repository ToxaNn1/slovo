import type { Json } from '@slovo/server-core';
import { customType, timestamp } from 'drizzle-orm/pg-core';

/** A time, as every table keeps it. */
export const time = (name: string) => timestamp(name, { withTimezone: true }).notNull();

/**
 * A `jsonb` column whose value reads back as it was kept. Drizzle's own
 * `jsonb` parses a text the driver has already read once more, so the text
 * `"123"` would come back as the number 123.
 */
export const syncedJson = customType<{ data: Json; driverData: unknown }>({
  dataType: () => 'jsonb',
  toDriver: (value) => JSON.stringify(value),
});
