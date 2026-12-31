import { sql } from 'drizzle-orm';
import { check, index, integer, jsonb, pgTable, text, uuid } from 'drizzle-orm/pg-core';

/** A link of a Service as the table keeps it: the other Service by its name. */
export interface StoredServiceLink {
  readonly to: string;
  readonly kind: 'constant' | 'scheduled';
}

/** A limit of a Service's plan as the table keeps it. */
export interface StoredServiceLimit {
  readonly name: string;
  readonly unit: string;
  readonly limit: number;
}

/**
 * The Services of «Сервіси», seeded with the eleven known ones.
 * A block's place on the canvas is fixed data; a link names the other Service.
 */
export const services = pgTable(
  'services',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull().unique(),
    /** `railway`, `cron` or `metered`: what the block shows. */
    kind: text('kind').notNull(),
    plan: text('plan'),
    monthlyPriceUsdCents: integer('monthly_price_usd_cents'),
    billingDay: integer('billing_day'),
    limits: jsonb('limits').$type<StoredServiceLimit[]>().notNull().default([]),
    x: integer('x').notNull(),
    y: integer('y').notNull(),
    links: jsonb('links').$type<StoredServiceLink[]>().notNull().default([]),
  },
  (table) => [
    check('services_kind', sql`${table.kind} in ('railway', 'cron', 'metered')`),
    check('services_price', sql`${table.monthlyPriceUsdCents} >= 0`),
    check('services_billing_day', sql`${table.billingDay} between 1 and 31`),
  ],
);

/**
 * The Service entries of «Сервіси»: a login or a link keeps its
 * value in the open, a password, token or recovery codes only sealed in the
 * Vault under `VAULT_KEY`. An entry goes with its Service.
 */
export const serviceEntries = pgTable(
  'service_entries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    serviceId: uuid('service_id')
      .notNull()
      .references(() => services.id, { onDelete: 'cascade' }),
    /** `login`, `link`, `password`, `token` or `recovery-codes`. */
    type: text('type').notNull(),
    label: text('label').notNull(),
    /** «Де використовується». */
    note: text('note'),
    /** The value of a login or a link. */
    openValue: text('open_value'),
    /** The sealed value of a password, a token or recovery codes. */
    sealedValue: text('sealed_value'),
  },
  (table) => [
    index('service_entries_service_id_idx').on(table.serviceId),
    check(
      'service_entries_type',
      sql`${table.type} in ('login', 'link', 'password', 'token', 'recovery-codes')`,
    ),
    check(
      'service_entries_value',
      sql`(${table.type} in ('login', 'link')) = (${table.openValue} is not null and ${table.sealedValue} is null) and (${table.openValue} is null) <> (${table.sealedValue} is null)`,
    ),
  ],
);
