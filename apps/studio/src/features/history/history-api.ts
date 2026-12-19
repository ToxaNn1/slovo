import {
  type HistoryItem,
  type HistoryPage,
  LIBRARY_ROUTES,
  type Rating,
} from '@slovo/contracts/studio';

import { serve, servedInProcess } from '../../served-in-process';
import { studioClient } from '../../studio-client';

/** The studio's history calls (ADR 0219): screens take it, tests pass the fake. */
export interface HistoryApi {
  /** One page of the shared history, newest first; `q` searches by word. */
  history(query: { q: string; cursor: string | null }): Promise<HistoryPage>;
  /** Rates one Scenario of a Generation: вдале or невдале, with a reason. */
  rate(generationId: string, scenario: number, rating: Rating): Promise<void>;
}

/** The history calls over HTTP, under `/api` on the studio's own host. */
export function httpHistoryApi(fetcher: typeof fetch = fetch): HistoryApi {
  const client = studioClient(fetcher);
  return {
    history: ({ q, cursor }) =>
      client.call(LIBRARY_ROUTES.history, {
        params: {},
        body: { ...(q === '' ? {} : { q }), ...(cursor === null ? {} : { cursor }) },
      }),
    async rate(generationId, scenario, rating) {
      const params = { id: generationId, scenario: String(scenario) };
      await client.call(LIBRARY_ROUTES.rate, { params, body: rating });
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
  const served = httpHistoryApi(
    servedInProcess([
      serve(LIBRARY_ROUTES.history, ({ body }) => {
        const query = { q: body.q ?? '', cursor: body.cursor ?? null };
        queries.push(query);
        const needle = query.q.toLocaleLowerCase('uk');
        const found = items.filter((item) =>
          subjectOf(item).toLocaleLowerCase('uk').includes(needle),
        );
        const start = query.cursor === null ? 0 : Number(query.cursor);
        const end = start + pageSize;
        const page = {
          items: found.slice(start, end),
          next: end < found.length ? String(end) : null,
        };
        return { kind: 'answer', answer: page };
      }),
      serve(LIBRARY_ROUTES.rate, ({ params, body: rating }) => {
        ratings.push({ generationId: params.id, scenario: Number(params.scenario), rating });
        return { kind: 'answer', answer: rating };
      }),
    ]),
  );
  return {
    queries,
    ratings,
    history: (query) => served.history(query),
    rate: (generationId, scenario, rating) => served.rate(generationId, scenario, rating),
  };
}
