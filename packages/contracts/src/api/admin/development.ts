import { z } from 'zod';

import { DayCountSchema } from './editions';

/**
 * The admin API (ADR 0088): what `apps/admin` and an Агент know of the
 * backend. Every procedure answers 404 while no Власник exists. A caller
 * signs in with an emailed code and a TOTP, and is then known by the admin
 * session cookie; every write carries the `x-slovo-admin` header. An Агент
 * token, sent as `Authorization: Bearer <token>`, is taken by the
 * content-writing procedures only: anywhere else a token answers 403, and
 * one that is unknown or revoked answers 401, as any other Bearer does.
 */
/** An open pull request on the repository, as Розробка lists it. */
const PullRequestSchema = z.object({
  number: z.number().int(),
  title: z.string(),
  author: z.string(),
  url: z.string(),
  draft: z.boolean(),
  updatedAt: z.iso.datetime(),
});

const FinishedCiSchema = z.object({
  state: z.enum(['success', 'failure']),
  url: z.string(),
  finishedAt: z.iso.datetime(),
});

const PendingCiSchema = z.object({ state: z.literal('pending'), url: z.string() });

/** One recent CI run on `main`: finished green or red, or still running. */
const RecentCiRunSchema = z.discriminatedUnion('state', [FinishedCiSchema, PendingCiSchema]);

/** The latest CI run on `main`: finished green or red, still running, or none yet. */
const MainCiSchema = z.discriminatedUnion('state', [
  FinishedCiSchema,
  PendingCiSchema,
  z.object({ state: z.literal('none') }),
]);

/** A version milestone (0.1 to 1.0) with its open and closed issues. */
const MilestoneSchema = z.object({
  title: z.string(),
  open: z.number().int(),
  closed: z.number().int(),
  dueOn: z.iso.datetime().nullable(),
});

/** A published release and its tag. */
const ReleaseSchema = z.object({
  tag: z.string(),
  name: z.string(),
  publishedAt: z.iso.datetime(),
  url: z.string(),
});

/** An EAS build of the one app (ADR 0065). */
const EasBuildSchema = z.object({
  id: z.string(),
  platform: z.enum(['ios', 'android']),
  profile: z.string(),
  status: z.enum(['finished', 'errored', 'canceled', 'in-progress']),
  appVersion: z.string().nullable(),
  buildNumber: z.string().nullable(),
  createdAt: z.iso.datetime(),
  url: z.string(),
});

/** What the backend read from GitHub, or that GitHub is unavailable. */
const GitHubBlockSchema = z.discriminatedUnion('state', [
  z.object({
    state: z.literal('ok'),
    fetchedAt: z.iso.datetime(),
    /** The latest read of GitHub failed and this is the last good answer. */
    stale: z.boolean(),
    pullRequests: z.array(PullRequestSchema),
    mainCi: MainCiSchema,
    /** The last 20 CI runs on `main`, newest first. */
    recentCi: z.array(RecentCiRunSchema),
    milestones: z.array(MilestoneSchema),
    releases: z.array(ReleaseSchema),
  }),
  z.object({ state: z.literal('unavailable') }),
]);

/** What the backend read from EAS, or that EAS is unavailable. */
const EasBlockSchema = z.discriminatedUnion('state', [
  z.object({
    state: z.literal('ok'),
    fetchedAt: z.iso.datetime(),
    /** The latest read of EAS failed and this is the last good answer. */
    stale: z.boolean(),
    builds: z.array(EasBuildSchema),
    /** How many builds started on each of the last 6 Kyiv days, oldest first, today last. */
    buildsPerDay: z.array(DayCountSchema),
  }),
  z.object({ state: z.literal('unavailable') }),
]);

/** The Розробка section: GitHub and EAS, each with the time of its data. */
export const DevelopmentSchema = z.object({ github: GitHubBlockSchema, eas: EasBlockSchema });

export type Development = z.infer<typeof DevelopmentSchema>;

export type PullRequest = z.infer<typeof PullRequestSchema>;

export type MainCi = z.infer<typeof MainCiSchema>;

export type RecentCiRun = z.infer<typeof RecentCiRunSchema>;

export type Milestone = z.infer<typeof MilestoneSchema>;

export type Release = z.infer<typeof ReleaseSchema>;

export type EasBuild = z.infer<typeof EasBuildSchema>;

/** A milestone `0.1` to `1.0`: the version an Owner check belongs to. */
export const OwnerCheckVersionSchema = z.string().regex(/^\d+\.\d+$/);

/** An Owner check; who added or ticked it is an email, an Агент or a server command. */
export const OwnerCheckSchema = z.object({
  id: z.number().int(),
  version: OwnerCheckVersionSchema,
  text: z.string(),
  addedBy: z.string(),
  addedAt: z.iso.datetime(),
  ticked: z.object({ at: z.iso.datetime(), by: z.string() }).nullable(),
});
