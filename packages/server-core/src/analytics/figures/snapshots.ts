import { ANALYTICS_PROPERTY as P, type AnalyticsPropertyName } from '@slovo/contracts';
import { SNAPSHOT_BANDS, type AnalyticsSnapshots } from '@slovo/contracts/admin-api';

import type { AnalyticsRow } from '../../ports';
import { figure, type Tab, type TabFigures } from './figure';

/**
 * The readers of each band, the lowest first, each band keyed by its lowest
 * number; a number below the first band or no number is left out. No band at
 * all while no reader came.
 */
function bandsOf(lows: readonly number[], rows: readonly AnalyticsRow[]): AnalyticsRow[] {
  const counts = lows.map(() => 0);
  let readers = 0;
  for (const { key, count } of rows) {
    const value = Number(key);
    if (key === '' || !Number.isFinite(value)) continue;
    const band = lows.findLastIndex((low) => low <= value);
    if (band === -1) continue;
    counts[band] = (counts[band] ?? 0) + count;
    readers += count;
  }
  return readers === 0
    ? []
    : lows.map((low, band) => ({ key: String(low), count: counts[band] ?? 0 }));
}

/** The figure of the readers by band of a number of their newest weekly snapshot. */
const bands = (name: string, property: AnalyticsPropertyName, lows: readonly number[]) =>
  figure({ figure: name, kind: 'newestSnapshotBy', property }, (rows) => bandsOf(lows, rows));

/** The weekly snapshot, on «Звички й поступ». */
export const SNAPSHOTS: TabFigures<Tab<AnalyticsSnapshots>> = {
  streak: bands('snapshotStreak', P.streak, SNAPSHOT_BANDS.streak),
  favorites: bands('snapshotFavorites', P.favorites, SNAPSHOT_BANDS.favorites),
  collections: bands('snapshotCollections', P.collections, SNAPSHOT_BANDS.collections),
  known: bands('snapshotKnown', P.known, SNAPSHOT_BANDS.known),
};
