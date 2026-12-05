/**
 * The paid steps of a free-style video, each run after the answer went out:
 * a new video, a rewrite by the owner's note, and the one repair of a
 * runtime error the Player met.
 */
import type { FreestyleRequest } from '@slovo/contracts/studio';

import { studioFreestyles } from '../../database/schema';
import { MODEL_FAILED, type PaidStep } from '../model-step';
import { freestyleAsk, freestyleRepairAsk, freestyleRewriteAsk } from './ask';
import { reviewed, writeModule, failure } from './freestyle-routes-module';
import {
  NOT_FOUND,
  costOf,
  type FreestyleDependencies,
  type FreestyleStore,
  type FreestyleUpdate,
} from './freestyle-routes-store';
import { screenshotKeys, type FreestyleRow } from './video';

export function createFreestyleSteps(
  { database, ports, steps }: Pick<FreestyleDependencies, 'database' | 'ports' | 'steps'>,
  { examples, itemOf, update, claim }: FreestyleStore,
) {
  const { db } = database;

  /** A step of a video, run after the answer went out; a crash leaves the row as `crashed` says. */
  function step<Worked>(
    paid: Omit<PaidStep<FreestyleRow, Worked, unknown>, 'calls'>,
    crashed: FreestyleUpdate,
  ) {
    return steps.inBackground(
      { ...paid, calls: (row) => ({ kind: 'freestyle', freestyleId: row.id }) },
      (row) => update(row.id, crashed),
    );
  }

  /** The answer of a route that started a step: the video, or why no step began. */
  async function answerOf(begun: Awaited<ReturnType<typeof step<unknown>>>, status: 201 | 202) {
    if (begun.kind === 'refused') return { body: begun.refusal, status: 429 } as const;
    if (begun.kind === 'taken') return { body: NOT_FOUND, status: 404 } as const;
    return { body: await itemOf(begun.owner), status } as const;
  }

  /**
   * A new free-style video: stored as `generating`, its module written,
   * self-reviewed on five stills and checked in the background. `from` is
   * the Scenario it was made from, if any.
   */
  async function start(
    request: FreestyleRequest,
    from: { readonly generationId: string; readonly scenario: number } | null,
  ) {
    const begun = await step(
      {
        begin: async (now) => {
          const [created] = await db
            .insert(studioFreestyles)
            .values({ createdAt: now, request, status: 'generating', ...from })
            .returning();
          if (created === undefined) throw new Error('the free-style video was not stored');
          return created;
        },
        work: async (created, model) => {
          const [shots, rated] = await Promise.all([screenshotKeys(database, request), examples()]);
          const ask = freestyleAsk({ request, screenshots: shots.length, examples: rated });
          const result = await writeModule(model, ask, 2);
          const review =
            result.kind === 'answered'
              ? await reviewed({ database, ports }, model, created.id, ask, request, result)
              : undefined;
          return { result, review };
        },
        end: (created, { result, review }, spent) =>
          update(
            created.id,
            result.kind === 'answered'
              ? {
                  ...costOf(spent),
                  status: 'ready',
                  module: review?.kind === 'reviewed' ? review.module : result.value,
                  version: 1,
                  repaired: result.repaired,
                }
              : { ...costOf(spent), status: 'failed', error: failure(result) },
          ),
      },
      { status: 'failed', error: MODEL_FAILED },
    );
    return answerOf(begun, 201);
  }

  /** The ready video rewritten by the owner's note. */
  async function rewrite(found: FreestyleRow, note: string) {
    const begun = await step(
      {
        begin: () => claim(found),
        work: async (_claimed, model) => {
          const [shots, rated] = await Promise.all([
            screenshotKeys(database, found.request),
            examples(),
          ]);
          const ask = freestyleRewriteAsk({
            request: found.request,
            screenshots: shots.length,
            examples: rated.filter((example) => example.module !== found.module),
            module: found.module,
            note,
          });
          return writeModule(model, ask, 2);
        },
        end: (_claimed, result, spent) =>
          update(
            found.id,
            result.kind === 'answered'
              ? {
                  ...costOf(spent),
                  status: 'ready',
                  module: result.value,
                  version: found.version + 1,
                  repaired: false,
                }
              : { ...costOf(spent), status: 'ready', error: failure(result) },
          ),
      },
      { status: 'ready', error: MODEL_FAILED },
    );
    return answerOf(begun, 202);
  }

  /** The one repair of the ready video for a runtime error the Player met. */
  async function repair(found: FreestyleRow, error: string) {
    const begun = await step(
      {
        begin: () => claim(found),
        work: async (_claimed, model) => {
          const [shots, rated] = await Promise.all([
            screenshotKeys(database, found.request),
            examples(),
          ]);
          const base = freestyleAsk({
            request: found.request,
            screenshots: shots.length,
            examples: rated,
          });
          const ask = freestyleRepairAsk(base, found.module, `at runtime: ${error}`);
          return writeModule(model, ask, 1);
        },
        end: (_claimed, result, spent) =>
          update(
            found.id,
            result.kind === 'answered'
              ? {
                  ...costOf(spent),
                  status: 'ready',
                  module: result.value,
                  version: found.version + 1,
                  repaired: true,
                }
              : { ...costOf(spent), status: 'ready', repaired: true, error: failure(result) },
          ),
      },
      { status: 'ready', repaired: true, error: MODEL_FAILED },
    );
    return answerOf(begun, 202);
  }

  return { start, rewrite, repair };
}
