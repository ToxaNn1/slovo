import type { Platform, RuleTargets, RuleVerdict } from '@slovo/contracts';
import { integer, jsonb, pgTable, primaryKey, text } from 'drizzle-orm/pg-core';

import { time } from './columns';

/**
 * The remote Feature Switch Rules the owner sets (ADR 0089), one row per
 * Rule: for one Edition and one feature, tried in `order`. A feature's Rules
 * are replaced together; the Action log keeps the ones before.
 */
export const switchRules = pgTable(
  'switch_rules',
  {
    editionId: text('edition_id').notNull(),
    /** The name of the Feature Switch, such as `game`. */
    feature: text('feature').notNull(),
    order: integer('order').notNull(),
    /** The Rule's id, which salts the Rollout on the device. */
    ruleId: text('rule_id').notNull(),
    verdict: jsonb('verdict').$type<RuleVerdict>().notNull(),
    targets: jsonb('targets').$type<RuleTargets>().notNull(),
    setAt: time('set_at'),
  },
  (table) => [primaryKey({ columns: [table.editionId, table.feature, table.order] })],
);

/**
 * The force-update minimums of an Edition (ADR 0089), one row per platform:
 * below `soft` the app asks the reader to update, below `hard` it waits for it.
 */
export const forceUpdateMinimums = pgTable(
  'force_update_minimums',
  {
    editionId: text('edition_id').notNull(),
    platform: text('platform').$type<Platform>().notNull(),
    soft: text('soft'),
    hard: text('hard'),
    setAt: time('set_at'),
  },
  (table) => [primaryKey({ columns: [table.editionId, table.platform] })],
);
