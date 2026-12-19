import {
  type GroupPostResult,
  RENDER_ROUTES,
  type RenderState,
  type StudioReply,
} from '@slovo/contracts/studio';

import { serve, servedInProcess } from '../../served-in-process';
import { postToGroup, type RenderLike } from './render-life';

/** A done Render no longer changes once its group post has settled. */
const settled = (state: RenderState) => state.status === 'done' && state.group !== 'pending';

/**
 * The in-memory Renders every fake API shares. Each server Render walks
 * through `states`, one step per `advance()`, and stays on the last; a browser
 * upload makes it done «by browser» with `browserMade`; a group post is logged
 * and fails or waits on demand.
 */
export function fakeRenders<R extends RenderLike>({
  states,
  name,
  browserMade,
}: {
  states: RenderState[];
  /** What the Render is called in a «no such render» error, e.g. `overlay render`. */
  name: string;
  /** The browser's video of a Render, as the server would keep it. */
  browserMade: (render: R) => { url: string; seconds: number };
}) {
  const first = states[0];
  if (first === undefined) throw new Error(`fake ${name}s need at least one state`);
  const renders = new Map<string, { render: R; step: number }>();
  const uploads: { renderId: string; video: Blob }[] = [];
  const sentToGroup: string[] = [];
  let nextPost: 'fail' | Promise<void> | undefined;
  const find = (renderId: string) => {
    const entry = renders.get(renderId);
    if (entry === undefined) throw new Error(`no ${name} ${renderId}`);
    return entry;
  };
  const group = servedInProcess([
    serve(RENDER_ROUTES.group, async ({ params }): Promise<StudioReply<GroupPostResult>> => {
      const entry = renders.get(params.id);
      if (entry === undefined) return { kind: 'not-found' };
      sentToGroup.push(params.id);
      const answer = nextPost;
      nextPost = undefined;
      if (answer === 'fail') {
        return {
          kind: 'refused',
          status: 502,
          refusal: { code: 'GROUP_POST_FAILED', message: 'the group post failed' },
        };
      }
      await answer;
      const { state } = entry.render;
      if (state.status === 'done') {
        entry.render = { ...entry.render, state: { ...state, group: 'sent' } };
      }
      return { kind: 'answer', answer: { group: 'sent' } };
    }),
  ]);
  return {
    uploads,
    sentToGroup,
    /** Queues a Render made from the first state. */
    add: (make: (state: RenderState) => R): R => {
      const render = make(first);
      renders.set(render.id, { render, step: 0 });
      return render;
    },
    /** Every Render queued, oldest first. */
    all: (): R[] => {
      return [...renders.values()].map(({ render }) => render);
    },
    advance: (): void => {
      for (const entry of renders.values()) entry.step += 1;
    },
    read: (renderId: string): Promise<R> => {
      const entry = find(renderId);
      const state = states[Math.min(entry.step, states.length - 1)];
      if (state !== undefined && !settled(entry.render.state)) {
        entry.render = { ...entry.render, state };
      }
      return Promise.resolve(entry.render);
    },
    upload: (renderId: string, video: Blob): Promise<R> => {
      uploads.push({ renderId, video });
      const entry = find(renderId);
      const made = browserMade(entry.render);
      entry.render = {
        ...entry.render,
        state: { status: 'done', by: 'browser', ...made, group: 'sent' },
      };
      return Promise.resolve(entry.render);
    },
    /** «Надіслати ще раз», served in process as the server serves it. */
    sendToGroup: (renderId: string): Promise<void> => postToGroup(group, renderId),
    /** The next group post fails. */
    failGroupNext: (): void => {
      nextPost = 'fail';
    },
    /** The next group post waits until the returned function is called. */
    holdGroupNext: (): (() => void) => {
      let release: () => void = () => undefined;
      nextPost = new Promise<void>((resolve) => {
        release = resolve;
      });
      return () => {
        release();
      };
    },
  };
}
