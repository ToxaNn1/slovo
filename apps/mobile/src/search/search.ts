import { fill } from '@slovo/contracts';
import type { Composition, EntryRowModel, SearchResults } from '@slovo/core';
import { useCallback, useEffect, useState } from 'react';

import { useComposition, useCompositionRead } from '../composition';
import { logError } from '../diagnostics/log';
import { keep } from '../keep';
import { editionStrings } from '../edition/edition';
import { useOpenEntry } from '../entry-ahead';

/** A group of the Search screen: the kind of Entry its results are. */
export type SearchGroupName = keyof SearchResults;

/** One group of results, under its chip («Слова», «Виправлення», …, «За значенням»). */
export interface SearchGroup {
  readonly name: SearchGroupName;
  readonly title: string;
  readonly data: readonly EntryRowModel[];
}

/**
 * What the Search screen shows for a query (board 09, screens 78 and 79):
 * nothing while it searches; «Продовжуй вводити» for a query Search does not
 * answer; under «Знайдено» the groups that found anything, in the order of the
 * kinds, «За значенням» last; «Нічого не знайдено» for a query that found
 * nothing, saying when it was too short for «За значенням»;
 * the error with a retry for a search that failed.
 */
export type SearchScreenModel =
  | { readonly state: 'searching' }
  | { readonly state: 'failed'; readonly retry: () => void }
  | { readonly state: 'keepTyping' }
  | { readonly state: 'found'; readonly groups: readonly SearchGroup[] }
  | { readonly state: 'nothingFound'; readonly tooShortForMeaning: boolean };

/** The groups in the order the screen shows them. */
const groupOrder: readonly SearchGroupName[] = [
  'words',
  'corrections',
  'idioms',
  'synonymRows',
  'tips',
  'byMeaning',
];

/** The group of each kind of Entry, whose title names the kind of a result in any group. */
const groupOfKind: Readonly<Record<EntryRowModel['kind'], Exclude<SearchGroupName, 'byMeaning'>>> =
  {
    word: 'words',
    correction: 'corrections',
    idiom: 'idioms',
    synonymRow: 'synonymRows',
    tip: 'tips',
  };

/** How VoiceOver names a result: the kind of its Entry and its title, «За значенням» too. */
export function resultLabel(row: EntryRowModel): string {
  const { groups, resultLabel: label } = editionStrings.search;
  return fill(label, { kind: groups[groupOfKind[row.kind]], text: row.title });
}

const searching: SearchScreenModel = { state: 'searching' };
const keepTyping: SearchScreenModel = { state: 'keepTyping' };

/**
 * The screen's model for a query: each kind's results, then «За значенням»,
 * as Entry rows, the empty groups left out.
 */
async function searchScreenModel(
  composition: Composition,
  query: string,
): Promise<SearchScreenModel> {
  if (!composition.search.answers(query)) return keepTyping;
  const results = await composition.search.search(query);
  const groups = await Promise.all(
    groupOrder.map(async (name) => {
      const rows = await Promise.all(results[name].map(({ id }) => composition.entryRow(id)));
      return {
        name,
        title: editionStrings.search.groups[name],
        data: rows.filter((row) => row !== undefined),
      };
    }),
  );
  const found = groups.filter(({ data }) => data.length > 0);
  if (found.length > 0) return { state: 'found', groups: found };
  return {
    state: 'nothingFound',
    tooShortForMeaning: !composition.search.answersByMeaning(query),
  };
}

/**
 * The results of the query as typed, read again on each change of it. The
 * results of a query typed over come too late and are dropped, so the screen
 * always shows the last one's. What Search reads starts to build as the
 * screen opens, and again over a composition reopened, so the first letters
 * seldom wait for it; a reader who never opens Search never pays for it.
 */
export function useSearchScreen(query: string): SearchScreenModel {
  const composition = useComposition();
  useEffect(() => {
    composition.search.prepare();
  }, [composition]);
  const read = useCallback(
    async (composition: Composition) => ({
      query,
      model: await searchScreenModel(composition, query),
    }),
    [query],
  );
  const reading = useCompositionRead(read, 'Could not search');
  if (reading.status === 'failed') return { state: 'failed', retry: reading.retry };
  // The results of an earlier query, kept until this one's come, or of one that failed, are not this query's.
  return reading.status === 'ready' && reading.value.query === query
    ? reading.value.model
    : searching;
}

/**
 * Opens a result's Entry card over Search, and keeps the query it was opened
 * from among the recent queries. Opening it makes nothing Seen.
 */
export function useOpenSearchResult(query: string): (entryId: string) => void {
  const composition = useComposition();
  const openEntryScreen = useOpenEntry();
  return useCallback(
    (entryId: string) => {
      void keep('the recent queries', composition.recentQueries.resultOpened(query));
      openEntryScreen(
        entryId,
        `/search/${entryId}?back=${encodeURIComponent(editionStrings.search.title)}`,
      );
    },
    [composition, openEntryScreen, query],
  );
}

/** The recent queries the Search screen offers while its field is empty, and «Очистити». */
export interface RecentQueriesModel {
  /**
   * The last 10 queries a result was opened from, newest first; `undefined`
   * until the first read comes, so the empty state does not flash over them.
   */
  readonly queries: readonly string[] | undefined;
  /** Empties them («Очистити»). */
  readonly clear: () => void;
}

/**
 * The recent queries, read again each time the field is emptied, so a query
 * kept by opening a result shows once the reader comes back to an empty field.
 */
export function useRecentQueries(fieldEmpty: boolean): RecentQueriesModel {
  const composition = useComposition();
  const [queries, setQueries] = useState<readonly string[] | undefined>(undefined);
  useEffect(() => {
    if (!fieldEmpty) return;
    let active = true;
    composition.recentQueries.list().then(
      (kept) => {
        if (active) setQueries(kept);
      },
      (error: unknown) => {
        logError('Could not read the recent queries', error);
      },
    );
    return () => {
      active = false;
    };
  }, [composition, fieldEmpty]);
  const clear = useCallback(() => {
    setQueries([]);
    void keep('the recent queries', composition.recentQueries.clear());
  }, [composition]);
  return { queries, clear };
}
