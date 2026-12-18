import type { Clock } from '@slovo/server-core';
import { eq, sql, type SQL } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';

import type { Database } from '../database/database';
import { studioModelCalls } from '../database/schema';
import { NO_USAGE, addUsage, costUsd, paidUsage } from './generation/pricing';
import type { SpendRefusal, StudioLimits } from './limits/studio-limits';
import { GUARD_OF, type ModelCallKind } from './model-calls';
import type { ScenarioAsk, StudioPorts, TokenUsage } from './studio-ports';

/** The owner's words for a model call that did not answer. */
export const MODEL_FAILED = 'Claude не відповів. Спробуй ще раз за хвилину.';

const REFUSALS: Record<SpendRefusal, string> = {
  DAILY_LIMIT:
    'На сьогодні генерації скінчились: ліміт дня вичерпано. Завтра лічильник почнеться знову.',
  MONTHLY_BUDGET: 'Бюджет місяця вичерпано: нові генерації стануть доступні наступного місяця.',
};

/** Whose model calls of each kind are, as `studio_model_calls` logs them; a pick is no one's. */
interface CallOwners {
  readonly generation: { readonly generationId: string };
  readonly rewrite: { readonly generationId: string };
  readonly freestyle: { readonly freestyleId: string };
  readonly 'post-pick': undefined;
  readonly caption: { readonly freestyleId: string };
}

/** A reply read: the value it holds, or its problem and the ask that repairs it. */
export type Read<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly problem: string; readonly repair: ScenarioAsk };

/** What an ask came to, with every token it was paid for. */
export type Answer<T> =
  | {
      readonly kind: 'answered';
      readonly value: T;
      /** Whether the value came from a repair. */
      readonly repaired: boolean;
      readonly usage: TokenUsage;
    }
  | { readonly kind: 'malformed'; readonly problem: string; readonly usage: TokenUsage }
  | { readonly kind: 'failed'; readonly usage: TokenUsage };

/** What an extra call came to: its text, or why there was none. */
export type Extra =
  | { readonly ok: true; readonly text: string; readonly usage: TokenUsage }
  | { readonly ok: false; readonly reason: string; readonly usage: TokenUsage };

/** The model as a step's work sees it: every call is logged with its cost. */
export interface StepModel {
  /**
   * Asks, and asks `repair` while the reply cannot be read and `attempts`
   * allow. Logged as one call, even when nothing came: it counts against
   * the day.
   */
  ask<T>(ask: ScenarioAsk, read: (text: string) => Read<T>, attempts: number): Promise<Answer<T>>;
  /** One call more, such as a self-review: logged only when it was paid for. */
  extra(ask: ScenarioAsk): Promise<Extra>;
}

/** What a step's calls cost together. */
export interface Spent {
  readonly usage: TokenUsage;
  readonly costUsd: number;
}

/**
 * One paid model step: the route says what to store, what to ask and what to
 * keep of the answer; the steps guard the spend, log the calls and decide
 * how the step ends when something breaks.
 */
export interface PaidStep<Owner, Worked, Ended, Kind extends ModelCallKind = ModelCallKind> {
  /** The kind of its calls, whose guard it begins past. */
  readonly kind: Kind;
  /** Past the spend guard: stores or claims the row; undefined when another call took it. */
  readonly begin: (now: Date) => Promise<Owner | undefined>;
  /** Whose its calls are, as they are logged. */
  readonly calls: (owner: Owner) => CallOwners[Kind];
  readonly work: (owner: Owner, model: StepModel) => Promise<Worked>;
  /** Keeps what the work came to, with what its calls cost; they are logged by now. */
  readonly end: (owner: Owner, worked: Worked, spent: Spent) => Promise<Ended>;
}

/** Why the step did not begin: the caps, or another call holds its row. */
type NotBegun =
  | {
      readonly kind: 'refused';
      readonly refusal: { readonly code: SpendRefusal; readonly message: string };
    }
  | { readonly kind: 'taken' };

export interface ModelStepDependencies {
  readonly database: Database;
  readonly clock: Clock;
  readonly writer: StudioPorts['writer'];
  /** The caps a step begins inside. */
  readonly limits: Pick<StudioLimits, 'admitModelCall'>;
}

const reasonOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

/** The studio's paid model steps; every model call of the studio's routes runs in one. */
export function createModelSteps({ database, clock, writer, limits }: ModelStepDependencies) {
  const running = new Set<Promise<void>>();

  async function begin<Owner>(
    step: Pick<PaidStep<Owner, never, never>, 'kind' | 'begin'>,
  ): Promise<NotBegun | { readonly kind: 'begun'; readonly owner: Owner; readonly now: Date }> {
    const refused = await limits.admitModelCall(GUARD_OF[step.kind]);
    const now = clock.now();
    if (refused !== undefined) {
      return { kind: 'refused', refusal: { code: refused, message: REFUSALS[refused] } };
    }
    const owner = await step.begin(now);
    return owner === undefined ? { kind: 'taken' } : { kind: 'begun', owner, now };
  }

  /** The work, its calls logged, then the end. */
  async function finish<Owner, Worked, Ended, Kind extends ModelCallKind>(
    step: PaidStep<Owner, Worked, Ended, Kind>,
    owner: Owner,
    now: Date,
  ): Promise<Ended> {
    const calls: TokenUsage[] = [];
    const model: StepModel = {
      async ask(first, read, attempts) {
        let usage = NO_USAGE;
        let next = first;
        let problem = '';
        let answer: Answer<never> | undefined;
        for (let attempt = 0; attempt < attempts; attempt += 1) {
          let reply;
          try {
            reply = await writer.write(next);
          } catch (cause) {
            usage = addUsage(usage, paidUsage(cause));
            answer = { kind: 'failed', usage };
            break;
          }
          usage = addUsage(usage, reply.usage);
          const value = read(reply.text);
          if (value.ok) {
            calls.push(usage);
            return { kind: 'answered', value: value.value, repaired: attempt > 0, usage };
          }
          problem = value.problem;
          next = value.repair;
        }
        calls.push(usage);
        return answer ?? { kind: 'malformed', problem, usage };
      },
      async extra(ask) {
        try {
          const reply = await writer.write(ask);
          if (costUsd(reply.usage) > 0) calls.push(reply.usage);
          return { ok: true, text: reply.text, usage: reply.usage };
        } catch (cause) {
          const usage = paidUsage(cause);
          if (costUsd(usage) > 0) calls.push(usage);
          return { ok: false, reason: reasonOf(cause), usage };
        }
      },
    };
    const worked = await step.work(owner, model);
    const of = step.calls(owner);
    let spent: Spent = { usage: NO_USAGE, costUsd: 0 };
    for (const usage of calls) {
      const cost = costUsd(usage);
      spent = { usage: addUsage(spent.usage, usage), costUsd: spent.costUsd + cost };
      await database.db.insert(studioModelCalls).values({
        at: now,
        kind: step.kind,
        ...of,
        inputTokens: usage.input,
        outputTokens: usage.output,
        cacheReadTokens: usage.cacheRead,
        cacheWriteTokens: usage.cacheWrite,
        costUsd: cost,
      });
    }
    return step.end(owner, worked, spent);
  }

  return {
    /** A step the request waits for; whatever breaks fails the request. */
    async inRequest<Owner, Worked, Ended, Kind extends ModelCallKind>(
      step: PaidStep<Owner, Worked, Ended, Kind>,
    ): Promise<
      NotBegun | { readonly kind: 'ended'; readonly owner: Owner; readonly ended: Ended }
    > {
      const begun = await begin(step);
      if (begun.kind !== 'begun') return begun;
      return {
        kind: 'ended',
        owner: begun.owner,
        ended: await finish(step, begun.owner, begun.now),
      };
    },

    /**
     * A step that goes on after the answer went out: a model call may take
     * longer than the 100 s Cloudflare holds a request open. The client polls
     * its row; whatever breaks unexpectedly ends it as `crashed` says, never
     * left `generating`.
     */
    async inBackground<Owner, Worked, Kind extends ModelCallKind>(
      step: PaidStep<Owner, Worked, unknown, Kind>,
      crashed: (owner: Owner) => Promise<unknown>,
    ): Promise<NotBegun | { readonly kind: 'begun'; readonly owner: Owner }> {
      const begun = await begin(step);
      if (begun.kind !== 'begun') return begun;
      const { owner, now } = begun;
      const work = finish(step, owner, now).then(
        () => undefined,
        async (cause: unknown) => {
          console.error(
            'a model step in the background failed',
            step.kind,
            step.calls(owner),
            cause,
          );
          await crashed(owner).catch(() => undefined);
        },
      );
      running.add(work);
      void work.finally(() => running.delete(work));
      return { kind: 'begun', owner };
    },

    /** Resolves once every step now in the background has ended. */
    async idle(): Promise<void> {
      while (running.size > 0) await Promise.all(running);
    },
  };
}

export type ModelSteps = ReturnType<typeof createModelSteps>;

/** Where a paid step's row is: its model call running, or ended. */
export type StepStatus = 'generating' | 'ready' | 'failed';

/** A row's stored status as the wire shows it. */
export const statusOf = (status: string): StepStatus =>
  status === 'ready' || status === 'failed' ? status : 'generating';

/**
 * The table whose rows an owner's paid steps take from `generating` to
 * `ready` or `failed`, declared once by the owner, with the writes of that
 * life. A step that breaks fails a new row; a row it reworks, one that was
 * ready before, goes back to `ready` and keeps what it had.
 */
export function stepTable(
  table: PgTable & { readonly status: PgColumn; readonly error: PgColumn },
  reworked?: SQL,
) {
  const broken =
    reworked === undefined
      ? 'failed'
      : sql<string>`case when ${reworked} then 'ready' else 'failed' end`;
  return {
    table,
    /** A row whose step has begun. */
    generating: { status: 'generating', error: null },
    /** A row whose step came to what it asked for. */
    ready: { status: 'ready' },
    /** A row whose step came to nothing, with why. */
    broken: (error: string) => ({ status: broken, error }),
    /** A row whose step broke unexpectedly or was cut off by a restart. */
    cutOff: { status: broken, error: MODEL_FAILED },
  } as const;
}

export type StepTable = ReturnType<typeof stepTable>;

/**
 * Settles the steps a stopped process left `generating` in the owners'
 * tables: their model call ran in that process only, so none of them can
 * finish, and each ends as cut off. The studio runs it once, before it
 * answers.
 */
export async function settleCutOffSteps(
  { db }: Database,
  tables: readonly StepTable[],
): Promise<void> {
  for (const { table, cutOff } of tables) {
    await db.update(table).set(cutOff).where(eq(table.status, 'generating'));
  }
}
