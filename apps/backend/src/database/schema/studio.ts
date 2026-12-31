import type {
  FreestyleRequest,
  GenerationRequest,
  GroupPostState,
  Overlay,
  PostItem,
  Reading,
  Scenario,
  WordPostCarousel,
} from '@slovo/contracts/studio';
import { sql } from 'drizzle-orm';
import {
  bigserial,
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import { time } from './columns';

/*
 * Студія Рупора (spec #2242): the private video studio's tables. The Word
 * database is read, never written; the files sit in R2 under `studio/`.
 */

/** The studio's switches: one row, id 1, made on first use. */
export const studioSettings = pgTable('studio_settings', {
  id: integer('id').primaryKey(),
  /** The shared password once the owner changed it in the admin; null keeps `STUDIO_PASSWORD_HASH`. */
  passwordHash: text('password_hash'),
  /** Off after 3 failed server renders in a row, until the owner turns it on in the admin. */
  serverRender: boolean('server_render').notNull().default(true),
  renderFailuresInRow: integer('render_failures_in_row').notNull().default(0),
  dailyGenerations: integer('daily_generations').notNull().default(30),
  /** The in-app monthly cap, in dollars; only the owner changes it. */
  monthlyUsd: doublePrecision('monthly_usd').notNull().default(30),
});

/** A signed-in device: the hash of its cookie's token, kept 90 days. */
export const studioSessions = pgTable(
  'studio_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tokenHash: text('token_hash').notNull(),
    createdAt: time('created_at'),
    expiresAt: time('expires_at'),
  },
  (table) => [
    uniqueIndex('studio_sessions_token_hash_idx').on(table.tokenHash),
    index('studio_sessions_expires_at_idx').on(table.expiresAt),
  ],
);

/** A wrong studio password from an IP address: the studio's own sign-in limit. */
export const studioSignInFailures = pgTable(
  'studio_sign_in_failures',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    ip: text('ip').notNull(),
    at: time('at'),
  },
  (table) => [index('studio_sign_in_failures_ip_at_idx').on(table.ip, table.at)],
);

/** One Generation: the request, its three Scenarios (edited in place) and what the model cost. */
export const studioGenerations = pgTable(
  'studio_generations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    createdAt: time('created_at'),
    request: jsonb('request').$type<GenerationRequest>().notNull(),
    /** The Word of our database it is about; null for a free word or idea. */
    wordId: text('word_id'),
    /** `generating`, `ready` or `failed`. */
    status: text('status').notNull(),
    error: text('error'),
    /** The Scenarios of a Generation about a Word; an idea's are in `readings`. */
    scenarios: jsonb('scenarios').$type<Scenario[]>().notNull().default([]),
    /** The Readings of a Generation about an idea. */
    readings: jsonb('readings').$type<Reading[]>().notNull().default([]),
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    cacheReadTokens: integer('cache_read_tokens').notNull().default(0),
    cacheWriteTokens: integer('cache_write_tokens').notNull().default(0),
    /** Every model call of the Generation, rewrites included, in dollars. */
    costUsd: doublePrecision('cost_usd').notNull().default(0),
  },
  (table) => [
    index('studio_generations_created_at_idx').on(table.createdAt),
    index('studio_generations_word_id_idx').on(table.wordId),
    check('studio_generations_status', sql`${table.status} in ('generating', 'ready', 'failed')`),
  ],
);

/**
 * A free-style video (#2256): the prompt, the module the model wrote for it
 * (rewritten in place), the one repair of each version and the rating.
 */
export const studioFreestyles = pgTable(
  'studio_freestyles',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    createdAt: time('created_at'),
    request: jsonb('request').$type<FreestyleRequest>().notNull(),
    /** The Generation and Scenario a Scenario's video was made from; null for a prompt's or a Reading's. */
    generationId: uuid('generation_id').references(() => studioGenerations.id, {
      onDelete: 'cascade',
    }),
    scenario: integer('scenario'),
    /** `generating`, `ready` or `failed`. */
    status: text('status').notNull(),
    error: text('error'),
    /** The module that passed the check; "" until one did. */
    module: text('module').notNull().default(''),
    version: integer('version').notNull().default(0),
    /** Whether the one automatic repair of this version was spent. */
    repaired: boolean('repaired').notNull().default(false),
    costUsd: doublePrecision('cost_usd').notNull().default(0),
    /** `good` or `bad`; null until rated. */
    verdict: text('verdict'),
    reason: text('reason').notNull().default(''),
    ratedAt: timestamp('rated_at', { withTimezone: true }),
    /** The ready-to-copy caption of its group post, written once; null until one was. */
    caption: text('caption'),
  },
  (table) => [
    index('studio_freestyles_created_at_idx').on(table.createdAt),
    index('studio_freestyles_rated_at_idx').on(table.ratedAt),
    index('studio_freestyles_generation_id_idx').on(table.generationId),
    check(
      'studio_freestyles_scenario',
      sql`(${table.generationId} is null) = (${table.scenario} is null)`,
    ),
    check('studio_freestyles_status', sql`${table.status} in ('generating', 'ready', 'failed')`),
    check(
      'studio_freestyles_verdict',
      sql`${table.verdict} is null or ${table.verdict} in ('good', 'bad')`,
    ),
  ],
);

/** An uploaded video our logo goes over («Наш логотип на відео», #2255), kept in R2 `studio/sources/`. */
export const studioSources = pgTable(
  'studio_sources',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    /** `video/mp4` or `video/quicktime`. */
    mime: text('mime').notNull(),
    bytes: integer('bytes').notNull(),
    /** The length and frame the browser read from the file. */
    seconds: doublePrecision('seconds').notNull(),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    key: text('key').notNull(),
    createdAt: time('created_at'),
  },
  (table) => [check('studio_sources_mime', sql`${table.mime} in ('video/mp4', 'video/quicktime')`)],
);

/**
 * A Render: of a Scenario of a Generation (`generation_id` and `scenario`),
 * of an uploaded video with our overlay (`source_id` and `overlay`, #2255),
 * or of a free-style video (`freestyle_id`, #2256): exactly one subject.
 */
export const studioRenders = pgTable(
  'studio_renders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    generationId: uuid('generation_id').references(() => studioGenerations.id, {
      onDelete: 'cascade',
    }),
    scenario: integer('scenario'),
    sourceId: uuid('source_id').references(() => studioSources.id, { onDelete: 'cascade' }),
    overlay: jsonb('overlay').$type<Overlay>(),
    /** The free-style video it renders (#2256). */
    freestyleId: uuid('freestyle_id').references(() => studioFreestyles.id, {
      onDelete: 'cascade',
    }),
    size: text('size').notNull(),
    /**
     * What it renders as it was asked for: a hash of the Scenario, or the
     * free-style module's version. A Render is asked for again only while
     * it matches; null on Renders made before it was kept, and on overlays.
     */
    revision: text('revision'),
    createdAt: time('created_at'),
    /** `queued`, `rendering`, `done` or `failed`. */
    status: text('status').notNull(),
    /** `server` or `browser`; null until done. */
    renderer: text('renderer'),
    progress: doublePrecision('progress').notNull().default(0),
    attempts: integer('attempts').notNull().default(0),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    /** The server time the render took, for the monthly cap. */
    durationMs: integer('duration_ms'),
    videoKey: text('video_key'),
    videoBytes: integer('video_bytes'),
    videoSeconds: doublePrecision('video_seconds'),
    error: text('error'),
    /**
     * How the Telegram group post of a done Render ended: `pending`, `sent`,
     * `failed` or `off` (no group set). Null until the Render is done.
     */
    groupPost: text('group_post').$type<GroupPostState>(),
  },
  (table) => [
    index('studio_renders_generation_id_idx').on(table.generationId),
    index('studio_renders_source_id_idx').on(table.sourceId),
    index('studio_renders_freestyle_id_idx').on(table.freestyleId),
    check(
      'studio_renders_kind',
      sql`(${table.generationId} is not null and ${table.scenario} is not null and ${table.sourceId} is null and ${table.overlay} is null and ${table.freestyleId} is null) or (${table.generationId} is null and ${table.scenario} is null and ${table.sourceId} is not null and ${table.overlay} is not null and ${table.freestyleId} is null) or (${table.generationId} is null and ${table.scenario} is null and ${table.sourceId} is null and ${table.overlay} is null and ${table.freestyleId} is not null)`,
    ),
    index('studio_renders_status_created_at_idx').on(table.status, table.createdAt),
    check('studio_renders_size', sql`${table.size} in ('9:16', '4:5', '1:1', '16:9')`),
    check(
      'studio_renders_status',
      sql`${table.status} in ('queued', 'rendering', 'done', 'failed')`,
    ),
    check(
      'studio_renders_renderer',
      sql`${table.renderer} is null or ${table.renderer} in ('server', 'browser')`,
    ),
    check(
      'studio_renders_group_post',
      sql`${table.groupPost} is null or ${table.groupPost} in ('pending', 'sent', 'failed', 'off')`,
    ),
  ],
);

/** The rating of one Scenario: вдале or невдале, with a reason. */
export const studioRatings = pgTable(
  'studio_ratings',
  {
    generationId: uuid('generation_id')
      .notNull()
      .references(() => studioGenerations.id, { onDelete: 'cascade' }),
    scenario: integer('scenario').notNull(),
    /** `good` or `bad`. */
    verdict: text('verdict').notNull(),
    reason: text('reason').notNull().default(''),
    ratedAt: time('rated_at'),
  },
  (table) => [
    primaryKey({ columns: [table.generationId, table.scenario] }),
    index('studio_ratings_rated_at_idx').on(table.ratedAt),
    check('studio_ratings_verdict', sql`${table.verdict} in ('good', 'bad')`),
  ],
);

/** A track of the shared music library. */
export const studioMusic = pgTable('studio_music', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  mime: text('mime').notNull(),
  bytes: integer('bytes').notNull(),
  seconds: doublePrecision('seconds').notNull(),
  key: text('key').notNull(),
  createdAt: time('created_at'),
});

/** An uploaded reference: an image, or a video's frames under one key prefix. */
export const studioReferences = pgTable(
  'studio_references',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** `image` or `video`. */
    kind: text('kind').notNull(),
    name: text('name').notNull(),
    bytes: integer('bytes').notNull(),
    /** The frames of a video, one per second; 1 for an image. */
    frames: integer('frames').notNull().default(1),
    key: text('key').notNull(),
    createdAt: time('created_at'),
  },
  (table) => [
    index('studio_references_created_at_idx').on(table.createdAt),
    check('studio_references_kind', sql`${table.kind} in ('image', 'video')`),
  ],
);

/**
 * Every model call of the studio that counts against its caps: a Generation
 * (its repair retry included) or a «Попросити Claude» rewrite, with what it
 * cost. Kept when its Generation is deleted, since the money was spent.
 */
export const studioModelCalls = pgTable(
  'studio_model_calls',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    at: time('at'),
    generationId: uuid('generation_id').references(() => studioGenerations.id, {
      onDelete: 'set null',
    }),
    /** The free-style video of a `freestyle` call (#2256). */
    freestyleId: uuid('freestyle_id').references(() => studioFreestyles.id, {
      onDelete: 'set null',
    }),
    /**
     * `generation`, `rewrite`, `freestyle`, `post-pick` (a «Пост» carousel's
     * Words) or `caption` (a free-style video's group post, outside the day's count).
     */
    kind: text('kind').notNull(),
    inputTokens: integer('input_tokens').notNull(),
    outputTokens: integer('output_tokens').notNull(),
    cacheReadTokens: integer('cache_read_tokens').notNull(),
    cacheWriteTokens: integer('cache_write_tokens').notNull(),
    costUsd: doublePrecision('cost_usd').notNull(),
  },
  (table) => [
    index('studio_model_calls_at_idx').on(table.at),
    check(
      'studio_model_calls_kind',
      sql`${table.kind} in ('generation', 'rewrite', 'freestyle', 'post-pick', 'caption')`,
    ),
  ],
);

/**
 * «Пост» (04.12): one static carousel of our Words, its texts as the owner
 * edited them. Its slides are PNGs in R2 at `studio/posts/<id>/<n>.png`.
 */
export const studioPosts = pgTable(
  'studio_posts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    createdAt: time('created_at'),
    carousel: jsonb('carousel').$type<WordPostCarousel>().notNull(),
    /** How the album's group post ended: `sent`, `failed` or `off`. */
    groupPost: text('group_post').$type<PostItem['group']>().notNull(),
  },
  (table) => [
    index('studio_posts_created_at_idx').on(table.createdAt),
    check('studio_posts_group_post', sql`${table.groupPost} in ('sent', 'failed', 'off')`),
  ],
);

/** The studio's alerts to the owner, one per cap and period (`day:2026-11-29`), so each is sent once. */
export const studioOwnerAlerts = pgTable('studio_owner_alerts', {
  key: text('key').primaryKey(),
  sentAt: time('sent_at'),
});
