import {
  normReading,
  scenarioSeconds,
  type Generation,
  type Reading,
  type Scenario,
} from '@slovo/contracts/studio';

import { studioGenerations } from '../../database/schema';
import { statusOf, stepTable } from '../model-step';

export type GenerationRow = typeof studioGenerations.$inferSelect;

/** The Generations a paid step makes: a new one fails when its step breaks. */
export const GENERATIONS = stepTable(studioGenerations);

/**
 * A Scenario of an idea Generation made before ideas got Readings, shown as
 * a Reading: those were word videos in our style.
 */
function readingOfOldScenario(scenario: Scenario): Reading {
  return normReading({
    title: scenario.title,
    story: scenario.why,
    seconds: scenarioSeconds(scenario),
    caption: scenario.caption,
    hashtags: scenario.hashtags,
    emoji: scenario.emoji,
    look: 'slovo',
  });
}

/** A stored Generation as the studio reads it: Scenarios for a Word, Readings for an idea. */
export function generationOf(row: GenerationRow): Generation {
  const fields = {
    id: row.id,
    createdAt: row.createdAt.toISOString(),
    request: row.request,
    status: statusOf(row.status),
    error: row.error,
    costUsd: row.costUsd,
  } as const;
  if (row.request.subject.kind === 'word') {
    return { kind: 'word', ...fields, scenarios: row.scenarios };
  }
  const readings =
    row.readings.length === 0 ? row.scenarios.map(readingOfOldScenario) : row.readings;
  return { kind: 'idea', ...fields, readings };
}
