import {
  type PostItem,
  PostItemSchema,
  PostListSchema,
  type PostPick,
  PostPickSchema,
  type PostWordDraft,
  PostWordDraftSchema,
  postSlideCount,
  STUDIO_WRITE_HEADER,
  type WordPostCarousel,
} from '@slovo/contracts/studio';

import { type AnswerSchema, parseAnswer } from '../../answer';

/** What an ask that may fail with the server's words gives back. */
export type PostResult<T> = { kind: 'ok'; value: T } | { kind: 'failed'; message: string };

/** The studio's «Пост» calls: screens take it, tests pass the fake. */
export interface PostApi {
  /** A Word slide drafted from the Entry, and the Word's Rarity. */
  postWord(wordId: string): Promise<PostWordDraft>;
  /** «Згенерувати підбірку»: Claude picks `count` Words of the theme from our base. */
  pickPost(theme: string, count: number): Promise<PostResult<PostPick>>;
  /** Draws the carousel, keeps it and posts it to the group. */
  makePost(carousel: WordPostCarousel): Promise<PostResult<PostItem>>;
  /** The latest carousels, newest first. */
  posts(): Promise<PostItem[]>;
  /** Sends a carousel's album to the group once more. */
  postToGroup(id: string): Promise<PostItem>;
}

const write = { credentials: 'same-origin', headers: { [STUDIO_WRITE_HEADER]: '1' } } as const;
const json = { ...write.headers, 'content-type': 'application/json' };

async function messageOf(response: Response, what: string): Promise<string> {
  const body: unknown = await response.json().catch(() => undefined);
  if (typeof body === 'object' && body !== null && 'message' in body) {
    if (typeof body.message === 'string') return body.message;
  }
  return `${what}: ${String(response.status)}`;
}

/** The «Пост» calls over HTTP, under `/api` on the studio's own host. */
export function httpPostApi(fetcher: typeof fetch = fetch): PostApi {
  const read = async <T>(response: Response, what: string, schema: AnswerSchema<T>): Promise<T> => {
    if (!response.ok) throw new Error(`${what}: ${String(response.status)}`);
    return parseAnswer(schema, await response.json(), what);
  };
  /** A 4xx or 5xx with the server's words is the owner's to read; anything else throws. */
  const result = async <T>(
    response: Response,
    what: string,
    schema: AnswerSchema<T>,
  ): Promise<PostResult<T>> => {
    if (response.ok) return { kind: 'ok', value: parseAnswer(schema, await response.json(), what) };
    if ([422, 429, 502, 503].includes(response.status)) {
      return { kind: 'failed', message: await messageOf(response, what) };
    }
    throw new Error(`${what}: ${String(response.status)}`);
  };
  return {
    async postWord(wordId) {
      const what = 'GET /api/posts/words';
      const response = await fetcher(`/api/posts/words/${encodeURIComponent(wordId)}`, {
        credentials: 'same-origin',
      });
      return read(response, what, PostWordDraftSchema);
    },
    async pickPost(theme, count) {
      const response = await fetcher('/api/posts/pick', {
        ...write,
        method: 'POST',
        headers: json,
        body: JSON.stringify({ theme, count }),
      });
      return result(response, 'POST /api/posts/pick', PostPickSchema);
    },
    async makePost(carousel) {
      const response = await fetcher('/api/posts', {
        ...write,
        method: 'POST',
        headers: json,
        body: JSON.stringify(carousel),
      });
      return result(response, 'POST /api/posts', PostItemSchema);
    },
    async posts() {
      const response = await fetcher('/api/posts', { credentials: 'same-origin' });
      return (await read(response, 'GET /api/posts', PostListSchema)).items;
    },
    async postToGroup(id) {
      const response = await fetcher(`/api/posts/${encodeURIComponent(id)}/group`, {
        ...write,
        method: 'POST',
      });
      return read(response, 'POST /api/posts/:id/group', PostItemSchema);
    },
  };
}

/** An in-memory «Пост», for tests and a backend-less look: the drafts and the pick are the test's. */
export function fakePostApi({
  drafts = [],
  pick,
}: {
  drafts?: PostWordDraft[];
  pick?: PostResult<PostPick>;
} = {}): PostApi & { made: WordPostCarousel[] } {
  const made: WordPostCarousel[] = [];
  const items: PostItem[] = [];
  return {
    made,
    postWord(wordId) {
      const draft = drafts.find((given) => given.wordId === wordId);
      return draft === undefined
        ? Promise.reject(new Error(`no draft of ${wordId}`))
        : Promise.resolve(draft);
    },
    pickPost: () => Promise.resolve(pick ?? { kind: 'failed', message: 'Claude не відповів.' }),
    makePost(carousel) {
      made.push(carousel);
      const id = crypto.randomUUID();
      const item: PostItem = {
        id,
        createdAt: new Date(0).toISOString(),
        carousel,
        slides: Array.from(
          { length: postSlideCount(carousel) },
          (_, at) => `/api/posts/${id}/slides/${String(at + 1)}.png`,
        ),
        zip: `/api/posts/${id}/slovo-post.zip`,
        group: 'sent',
      };
      items.unshift(item);
      return Promise.resolve({ kind: 'ok', value: item });
    },
    posts: () => Promise.resolve([...items]),
    postToGroup(id) {
      const item = items.find((given) => given.id === id);
      return item === undefined ? Promise.reject(new Error('no post')) : Promise.resolve(item);
    },
  };
}
