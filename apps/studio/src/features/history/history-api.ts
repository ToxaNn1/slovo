import {
  type HistoryItem,
  type HistoryPage,
  HistoryPageSchema,
  type Rating,
  STUDIO_WRITE_HEADER,
} from '@slovo/contracts/studio';

import { parseAnswer } from '../../answer';

/** The studio's history calls (ADR 0219): screens take it, tests pass the fake. */
export interface HistoryApi {
  /** One page of the shared history, newest first; `q` searches by word. */
  history(query: { q: string; cursor: string | null }): Promise<HistoryPage>;
  /** Rates one Scenario of a Generation: вдале or невдале, with a reason. */
  rate(generationId: string, scenario: number, rating: Rating): Promise<void>;
}

/** The history calls over HTTP, under `/api` on the studio's own host. */
export function httpHistoryApi(fetcher: typeof fetch = fetch): HistoryApi {
  return {
    async history({ q, cursor }) {
      const params = new URLSearchParams();
      if (q !== '') params.set('q', q);
      if (cursor !== null) params.set('cursor', cursor);
      const query = params.size > 0 ? `?${params.toString()}` : '';
      const response = await fetcher(`/api/history${query}`, { credentials: 'same-origin' });
      if (!response.ok) throw new Error(`GET /api/history: ${String(response.status)}`);
      return parseAnswer(HistoryPageSchema, await response.json(), 'GET /api/history');
    },
    async rate(generationId, scenario, rating) {
      const path = `/api/generations/${encodeURIComponent(generationId)}/ratings/${String(scenario)}`;
      const response = await fetcher(path, {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', [STUDIO_WRITE_HEADER]: '1' },
        body: JSON.stringify(rating),
      });
      if (!response.ok) throw new Error(`PUT ${path}: ${String(response.status)}`);
    },
  };
}

/** The word or idea a Generation was made for. */
export function subjectOf(item: HistoryItem): string {
  const { subject } = item.generation.request;
  return subject.kind === 'word' ? subject.lemma : subject.text;
}

/** An in-memory shared history, newest first, `pageSize` items a page. */
export function fakeHistoryApi({
  items,
  pageSize = 20,
}: {
  items: HistoryItem[];
  pageSize?: number;
}): HistoryApi & {
  queries: { q: string; cursor: string | null }[];
  ratings: { generationId: string; scenario: number; rating: Rating }[];
} {
  const queries: { q: string; cursor: string | null }[] = [];
  const ratings: { generationId: string; scenario: number; rating: Rating }[] = [];
  return {
    queries,
    ratings,
    history(query) {
      queries.push(query);
      const needle = query.q.toLocaleLowerCase('uk');
      const found = items.filter((item) =>
        subjectOf(item).toLocaleLowerCase('uk').includes(needle),
      );
      const start = query.cursor === null ? 0 : Number(query.cursor);
      const end = start + pageSize;
      return Promise.resolve({
        items: found.slice(start, end),
        next: end < found.length ? String(end) : null,
      });
    },
    rate(generationId, scenario, rating) {
      ratings.push({ generationId, scenario, rating });
      return Promise.resolve();
    },
  };
}
