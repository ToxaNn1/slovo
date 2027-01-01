import {
  ANALYTICS_EVENT as E,
  ANALYTICS_PROPERTY as P,
  type AnalyticsEventName,
  type AnalyticsPropertyName,
} from '@slovo/contracts';
import type { AnalyticsContentUse, MarkCounts } from '@slovo/contracts/admin-api';

import type { AnalyticsRow } from '../../ports';
import { markKey } from '../keys/mark-key';
import { eventsBy, figure, type Tab, type TabFigures } from './figure';
import { mostFirstOf } from './rows';

/**
 * The Known and Unknown marks of each key from the rows of mark and key pairs.
 * A row of another mark is dropped.
 */
function marksOf(rows: readonly AnalyticsRow[]): MarkCounts[] {
  const marks = new Map<string, { known: number; unknown: number }>();
  for (const { key, count } of rows) {
    const parsed = markKey.parse(key);
    if (parsed === undefined) continue;
    const { mark, of } = parsed;
    const counts = marks.get(of) ?? { known: 0, unknown: 0 };
    counts[mark] += count;
    marks.set(of, counts);
  }
  return [...marks]
    .filter(([, { known, unknown }]) => known + unknown > 0)
    .map(([key, { known, unknown }]) => ({
      key,
      known,
      unknown,
      knownPercent: Math.round((known / (known + unknown)) * 100),
    }));
}

/** The marks of each key, the most marked first. */
const mostMarked = (rows: readonly AnalyticsRow[]) =>
  marksOf(rows).sort(
    (a, b) => b.known + b.unknown - (a.known + a.unknown) || a.key.localeCompare(b.key),
  );

/** The ask of the events of one name by a property, those without it under an empty key. */
const usesBy = (figure: string, event: AnalyticsEventName, property: AnalyticsPropertyName) =>
  eventsBy(figure, event, { property, absent: '' });

/** How readers mark, use and share Entries, on «Вміст»; Categories and Narrator Voices by their ids. */
export const CONTENT_USE: TabFigures<Tab<AnalyticsContentUse>> = {
  // By Rarity, an Entry without one last.
  marksByRarity: figure({ figure: 'marksByRarity', kind: 'marksBy', property: P.rarity }, (rows) =>
    marksOf(rows).sort(
      (a, b) => Number(a.key === '') - Number(b.key === '') || a.key.localeCompare(b.key),
    ),
  ),
  marksByCategory: figure(
    { figure: 'marksByCategory', kind: 'marksBy', property: P.categoryId },
    mostMarked,
  ),
  marksByEntryKind: figure(
    { figure: 'marksByEntryKind', kind: 'marksBy', property: P.entryKind },
    mostMarked,
  ),
  pronunciations: figure(
    usesBy('pronunciationsByEntryKind', E.pronunciationPlayed, P.entryKind),
    mostFirstOf,
  ),
  // A play sent without its Narrator Voice is left out.
  pronunciationsByNarratorVoice: figure(
    usesBy('pronunciationsByNarratorVoice', E.pronunciationPlayed, P.narratorVoice),
    (rows) => mostFirstOf(rows.filter(({ key }) => key !== '')),
  ),
  historyOpens: figure(
    usesBy('historyOpensByEntryKind', E.wordHistoryOpened, P.entryKind),
    mostFirstOf,
  ),
  favoritesAdded: figure(
    usesBy('favoritesAddedByEntryKind', E.favoriteAdded, P.entryKind),
    mostFirstOf,
  ),
  favoritesRemoved: figure(
    usesBy('favoritesRemovedByEntryKind', E.favoriteRemoved, P.entryKind),
    mostFirstOf,
  ),
  shares: figure(usesBy('sharesByCard', E.shareCardShared, P.card), mostFirstOf),
  searchesWithoutResult: figure(
    usesBy('searchesWithoutResultByLength', E.searchNoResult, P.queryLength),
    (rows) => [...rows].sort((a, b) => Number(a.key) - Number(b.key)),
  ),
};
