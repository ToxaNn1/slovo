import { type RenderState, STUDIO_WRITE_HEADER } from '@slovo/contracts/studio';

/**
 * What every studio Render shares (Scenario, overlay, free-style): the
 * «Надіслати ще раз» group post and when a Render's state stops changing.
 */

const write = { credentials: 'same-origin', headers: { [STUDIO_WRITE_HEADER]: '1' } } as const;

/**
 * «Надіслати ще раз» over HTTP: `POST /api/renders/:id/group` serves every
 * Render (Scenario, overlay, free-style); it rejects when the post failed.
 */
export async function postToGroup(fetcher: typeof fetch, renderId: string): Promise<void> {
  const path = `/api/renders/${encodeURIComponent(renderId)}/group`;
  const response = await fetcher(path, { ...write, method: 'POST' });
  if (!response.ok) throw new Error(`POST ${path}: ${String(response.status)}`);
}

/** A done Render no longer changes once its group post has settled. */
export const settled = (state: RenderState) => state.status === 'done' && state.group !== 'pending';

/** The in-memory group post every fake API shares: logs each post, fails or waits on demand. */
export function fakeGroupPost() {
  const sentToGroup: string[] = [];
  let next: 'fail' | Promise<void> | undefined;
  return {
    sentToGroup,
    /** The next group post fails. */
    failGroupNext: () => {
      next = 'fail';
    },
    /** The next group post waits until the returned function is called. */
    holdGroupNext: () => {
      let release: () => void = () => undefined;
      next = new Promise<void>((resolve) => {
        release = resolve;
      });
      return () => {
        release();
      };
    },
    /** Posts the Render; the caller marks it sent when this resolves. */
    post: async (renderId: string): Promise<void> => {
      sentToGroup.push(renderId);
      const answer = next;
      next = undefined;
      if (answer === 'fail') throw new Error('POST /group: 502');
      await answer;
    },
  };
}

/** A done state with its group post sent; any other state stays as it is. */
export const sentState = (state: RenderState): RenderState =>
  state.status === 'done' ? { ...state, group: 'sent' } : state;
