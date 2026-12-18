/**
 * The paid steps of a free-style video, each run after the answer went out:
 * a new video, a rewrite by the owner's note, and the one repair of a
 * runtime error the Player met.
 */
import type { FreestyleItem, FreestyleRequest } from '@slovo/contracts/studio';

import { studioFreestyles } from '../../database/schema';
import type { SpendRefusal } from '../limits/studio-limits';
import type { PaidStep } from '../model-step';
import { freestyleAsk, freestyleRepairAsk, freestyleRewriteAsk } from './ask';
import { reviewed, writeModule, failure } from './freestyle-routes-module';
import {
  FREESTYLES,
  costOf,
  type FreestyleDependencies,
  type FreestyleStore,
  type FreestyleUpdate,
} from './freestyle-routes-store';
import { screenshotKeys, type FreestyleRow } from './video';

/**
 * What starting a step came to: the video, the caps' refusal, or nothing to
 * start, when another call took the video first.
 */
export type Started =
  | { readonly kind: 'started'; readonly item: FreestyleItem }
  | {
      readonly kind: 'refused';
      readonly refusal: { readonly code: SpendRefusal; readonly message: string };
    }
  | { readonly kind: 'missing' };

export function createFreestyleSteps(
  { database, ports, steps }: Pick<FreestyleDependencies, 'database' | 'ports' | 'steps'>,
  { examples, itemOf, update, claim }: FreestyleStore,
) {
  const { db } = database;

  /**
   * A step of a video, run after the answer went out; a crash ends the row
   * as cut off, with what `crashed` adds.
   */
  function step<Worked>(
    paid: Omit<PaidStep<FreestyleRow, Worked, unknown, 'freestyle'>, 'kind' | 'calls'>,
    crashed: FreestyleUpdate = {},
  ) {
    return steps.inBackground(
      { ...paid, kind: 'freestyle', calls: (row) => ({ freestyleId: row.id }) },
      (row) => update(row.id, { ...FREESTYLES.cutOff, ...crashed }),
    );
  }

  /** What a step's start came to: the video, or why no step began. */
  async function outcomeOf(begun: Awaited<ReturnType<typeof step<unknown>>>): Promise<Started> {
    if (begun.kind === 'refused') return { kind: 'refused', refusal: begun.refusal };
    if (begun.kind === 'taken') return { kind: 'missing' };
    return { kind: 'started', item: await itemOf(begun.owner) };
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
    const begun = await step({
      begin: async (now) => {
        const [created] = await db
          .insert(studioFreestyles)
          .values({ createdAt: now, request, ...FREESTYLES.generating, ...from })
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
                ...FREESTYLES.ready,
                module: review?.kind === 'reviewed' ? review.module : result.value,
                version: 1,
                repaired: result.repaired,
              }
            : { ...costOf(spent), ...FREESTYLES.broken(failure(result)) },
        ),
    });
    return outcomeOf(begun);
  }

  /** The ready video rewritten by the owner's note. */
  async function rewrite(found: FreestyleRow, note: string) {
    const begun = await step({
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
                ...FREESTYLES.ready,
                module: result.value,
                version: found.version + 1,
                repaired: false,
              }
            : { ...costOf(spent), ...FREESTYLES.broken(failure(result)) },
        ),
    });
    return outcomeOf(begun);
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
                  ...FREESTYLES.ready,
                  module: result.value,
                  version: found.version + 1,
                  repaired: true,
                }
              : { ...costOf(spent), ...FREESTYLES.broken(failure(result)), repaired: true },
          ),
      },
      { repaired: true },
    );
    return outcomeOf(begun);
  }

  return { start, rewrite, repair };
}
