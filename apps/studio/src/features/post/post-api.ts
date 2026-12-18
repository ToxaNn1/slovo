import {
  POST_ROUTES,
  type PostItem,
  type PostPick,
  type PostWordDraft,
  postSlideCount,
  studioPath,
  type WordPostCarousel,
} from '@slovo/contracts/studio';

import { serve, servedInProcess } from '../../served-in-process';
import { type StudioResult, studioClient } from '../../studio-client';

/** What an ask that may fail with the server's words gives back. */
export type PostResult<T> = StudioResult<T>;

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

/** The «Пост» calls over HTTP, under `/api` on the studio's own host. */
export function httpPostApi(fetcher: typeof fetch = fetch): PostApi {
  const client = studioClient(fetcher);
  return {
    postWord: (wordId) => client.call(POST_ROUTES.word, { params: { wordId }, body: undefined }),
    pickPost: (theme, count) =>
      client.attempt(POST_ROUTES.pick, { params: {}, body: { theme, count } }),
    makePost: (carousel) => client.attempt(POST_ROUTES.make, { params: {}, body: carousel }),
    posts: async () => (await client.call(POST_ROUTES.list, { params: {}, body: undefined })).items,
    postToGroup: (id) => client.call(POST_ROUTES.group, { params: { id }, body: undefined }),
  };
}

/**
 * An in-memory «Пост», for tests and a backend-less look: the HTTP calls over
 * the declared routes served in process; the drafts and the pick are the
 * test's.
 */
export function fakePostApi({
  drafts = [],
  pick,
}: {
  drafts?: PostWordDraft[];
  pick?: PostResult<PostPick>;
} = {}): PostApi & { made: WordPostCarousel[] } {
  const made: WordPostCarousel[] = [];
  const items: PostItem[] = [];
  const served = servedInProcess([
    serve(POST_ROUTES.word, ({ params }) => {
      const draft = drafts.find((given) => given.wordId === params.wordId);
      return draft === undefined ? { kind: 'not-found' } : { kind: 'answer', answer: draft };
    }),
    serve(POST_ROUTES.pick, () => {
      const picked = pick ?? { kind: 'failed', message: 'Claude не відповів.' };
      return picked.kind === 'ok'
        ? { kind: 'answer', answer: picked.value }
        : {
            kind: 'refused',
            status: 502,
            refusal: { code: 'MODEL_FAILED', message: picked.message },
          };
    }),
    serve(POST_ROUTES.make, ({ body: carousel }) => {
      made.push(carousel);
      const id = crypto.randomUUID();
      const item: PostItem = {
        id,
        createdAt: new Date(0).toISOString(),
        carousel,
        slides: Array.from({ length: postSlideCount(carousel) }, (_, at) =>
          studioPath(POST_ROUTES.slide.path, { id, file: `${String(at + 1)}.png` }),
        ),
        zip: studioPath(POST_ROUTES.zip.path, { id }),
        group: 'sent',
      };
      items.unshift(item);
      return { kind: 'answer', answer: item };
    }),
    serve(POST_ROUTES.list, () => ({ kind: 'answer', answer: { items } })),
    serve(POST_ROUTES.group, ({ params }) => {
      const item = items.find((given) => given.id === params.id);
      return item === undefined ? { kind: 'not-found' } : { kind: 'answer', answer: item };
    }),
  ]);
  return { made, ...httpPostApi(served) };
}
