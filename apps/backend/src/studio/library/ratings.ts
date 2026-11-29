import type { Rating, Scenario, Subject } from '@slovo/contracts/studio';
import type { Clock } from '@slovo/server-core';
import { desc, eq } from 'drizzle-orm';

import type { Database } from '../../database/database';
import { studioGenerations, studioRatings } from '../../database/schema';

/** The ratings the next Generation's prompt learns from. */
export const PROMPT_RATINGS = 20;

/**
 * Rates Scenario `scenario` of a Generation; a second rating replaces the
 * first. False when the Generation or that Scenario is not there.
 */
export async function rateScenario(
  { db }: Database,
  clock: Clock,
  { generationId, scenario, rating }: { generationId: string; scenario: number; rating: Rating },
): Promise<boolean> {
  const [generation] = await db
    .select({ scenarios: studioGenerations.scenarios })
    .from(studioGenerations)
    .where(eq(studioGenerations.id, generationId));
  if (generation === undefined || scenario >= generation.scenarios.length) return false;
  const values = { verdict: rating.verdict, reason: rating.reason, ratedAt: clock.now() };
  await db
    .insert(studioRatings)
    .values({ generationId, scenario, ...values })
    .onConflictDoUpdate({
      target: [studioRatings.generationId, studioRatings.scenario],
      set: values,
    });
  return true;
}

/** One rated Scenario, for the prompt's lessons. */
export interface RatedScenario {
  readonly subject: Subject;
  readonly scenario: Scenario;
  readonly verdict: Rating['verdict'];
  readonly reason: string;
  readonly ratedAt: Date;
}

/** The last ratings, newest first, each with its Scenario and what it was about. */
export async function recentRatings(
  { db }: Database,
  limit = PROMPT_RATINGS,
): Promise<RatedScenario[]> {
  const rows = await db
    .select({
      request: studioGenerations.request,
      scenarios: studioGenerations.scenarios,
      scenario: studioRatings.scenario,
      verdict: studioRatings.verdict,
      reason: studioRatings.reason,
      ratedAt: studioRatings.ratedAt,
    })
    .from(studioRatings)
    .innerJoin(studioGenerations, eq(studioGenerations.id, studioRatings.generationId))
    .orderBy(
      desc(studioRatings.ratedAt),
      desc(studioRatings.generationId),
      desc(studioRatings.scenario),
    )
    .limit(limit);
  return rows.flatMap((row) => {
    const scenario = row.scenarios[row.scenario];
    if (scenario === undefined) return [];
    return [
      {
        subject: row.request.subject,
        scenario,
        verdict: verdictOf(row.verdict),
        reason: row.reason,
        ratedAt: row.ratedAt,
      },
    ];
  });
}

/** The table's check keeps the verdict to these two. */
export const verdictOf = (verdict: string): Rating['verdict'] =>
  verdict === 'good' ? 'good' : 'bad';
