import { ANALYTICS_EVENT as E, type AnalyticsEventName } from '@slovo/contracts';
import type { AnalyticsGames, GameModeCounts } from '@slovo/contracts/admin-api';

import type { AnalyticsRow } from '../../ports';
import { figureOf, type Tab, type TabFigures } from './figure';

/** The Games of each mode any of the reads names, the most started first. */
function gamesOf(reads: {
  started: readonly AnalyticsRow[];
  finished: readonly AnalyticsRow[];
  won: readonly AnalyticsRow[];
  medians: readonly AnalyticsRow[];
  totals: readonly AnalyticsRow[];
  abandoned: readonly AnalyticsRow[];
}): GameModeCounts[] {
  const of = (rows: readonly AnalyticsRow[]) => new Map(rows.map(({ key, count }) => [key, count]));
  const started = of(reads.started);
  const finished = of(reads.finished);
  const won = of(reads.won);
  const medians = of(reads.medians);
  const totals = of(reads.totals);
  const abandoned = of(reads.abandoned);
  const modes = new Set([...started.keys(), ...finished.keys(), ...abandoned.keys()]);
  return [...modes]
    .map((mode) => {
      const begun = started.get(mode) ?? 0;
      const ended = finished.get(mode) ?? 0;
      const median = medians.get(mode);
      const finishedSeconds = Math.round(totals.get(mode) ?? 0);
      const abandonedSeconds = Math.round(abandoned.get(mode) ?? 0);
      return {
        mode,
        started: begun,
        finished: ended,
        unfinished: Math.max(0, begun - ended),
        wonPercent: ended === 0 ? null : Math.round(((won.get(mode) ?? 0) / ended) * 100),
        medianSeconds: ended === 0 || median === undefined ? null : Math.round(median),
        totalSeconds: finishedSeconds + abandonedSeconds,
        abandonedSeconds,
      };
    })
    .sort((a, b) => b.started - a.started || a.mode.localeCompare(b.mode));
}

/** The ask of the Games of each Game Mode, or of a number of their seconds. */
const byMode = (
  figure: string,
  event: AnalyticsEventName,
  count: 'events' | 'medianSeconds' | 'totalSeconds',
) => ({ figure, kind: 'gamesByMode', event, games: 'all', count }) as const;

/** «Ігри». */
export const GAMES: TabFigures<Tab<AnalyticsGames>> = {
  games: figureOf(
    {
      started: byMode('gamesStarted', E.gameStarted, 'events'),
      finished: byMode('gamesFinished', E.gameFinished, 'events'),
      won: { ...byMode('gamesWon', E.gameFinished, 'events'), games: 'won' },
      medians: byMode('gameMedianSeconds', E.gameFinished, 'medianSeconds'),
      totals: byMode('gameTotalSeconds', E.gameFinished, 'totalSeconds'),
      abandoned: byMode('gameAbandonedSeconds', E.gameAbandoned, 'totalSeconds'),
    },
    gamesOf,
  ),
};
