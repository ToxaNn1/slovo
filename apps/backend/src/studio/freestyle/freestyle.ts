/**
 * The free-style module (ticket #2256, ADR 0221): a new video, a Scenario's
 * video, a rewrite by the owner's note and the one repair of a runtime error.
 * It holds the rules and answers with outcomes; the routes only speak HTTP.
 */
import type { FreestyleRequest } from '@slovo/contracts/studio';
import { eq } from 'drizzle-orm';

import { studioGenerations } from '../../database/schema';
import { entryOf } from '../generation/scenario-video';
import { createFreestyleSteps, type Started } from './freestyle-routes-steps';
import type { FreestyleDependencies, FreestyleStore } from './freestyle-routes-store';
import { repairOf, reworkable, scenarioOf } from './rules';
import { scenarioFreestyle } from './scenario';

/** What a repair came to: also the repair already spent. */
export type Repaired = Started | { readonly kind: 'spent' };

export function createFreestyles(
  { database, ports, steps }: Pick<FreestyleDependencies, 'database' | 'ports' | 'steps'>,
  store: FreestyleStore,
) {
  const { db } = database;
  const { rowOf } = store;
  const paid = createFreestyleSteps({ database, ports, steps }, store);
  const missing: Started = { kind: 'missing' };

  return {
    /** A new free-style video from the owner's request. */
    start: (request: FreestyleRequest) => paid.start(request, null),

    /** The video of a ready word Generation's Scenario: the free-style pipeline, the Scenario its prompt. */
    async fromScenario(generationId: string, index: number): Promise<Started> {
      const [generation] = await db
        .select()
        .from(studioGenerations)
        .where(eq(studioGenerations.id, generationId));
      const source = scenarioOf(generation, index);
      if (source === undefined) return missing;
      const request = scenarioFreestyle({
        request: source.request,
        lemma: source.lemma,
        entry: await entryOf(database, source.wordId),
        scenario: source.scenario,
      });
      return paid.start(request, { generationId, scenario: index });
    },

    /** The ready video rewritten by the owner's note. */
    async rewrite(id: string, note: string): Promise<Started> {
      const found = await rowOf(id);
      return reworkable(found) ? paid.rewrite(found, note) : missing;
    },

    /** The one repair of the ready video, for the version the Player ran. */
    async repair(
      id: string,
      report: { readonly version: number; readonly error: string },
    ): Promise<Repaired> {
      const found = await rowOf(id);
      const verdict = repairOf(found, report.version);
      return verdict.kind === 'repair' ? paid.repair(verdict.found, report.error) : verdict;
    },
  };
}
