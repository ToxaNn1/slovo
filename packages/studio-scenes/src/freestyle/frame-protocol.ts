import { FreestyleVideoSchema } from '@slovo/contracts/studio';

import { z } from 'zod';

export { FREESTYLE_FRAME_CSP, FREESTYLE_FRAME_PATH } from '@slovo/contracts/studio';

/*
 * The page's Player of a free-style video (#2256) is a sandboxed frame
 * (`sandbox="allow-scripts"`, an opaque origin) on the studio's host. The
 * page and the frame talk only through these messages.
 */

/** The longest error the frame tells the page. */
const ERROR_CHARACTERS = 2000;

const PageMessageSchema = z.strictObject({ kind: z.literal('show'), video: FreestyleVideoSchema });
export type PageMessage = z.infer<typeof PageMessageSchema>;

const FrameMessageSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('ready') }),
  z.strictObject({
    kind: z.literal('error'),
    error: z.string().transform((error) => error.slice(0, ERROR_CHARACTERS)),
  }),
]);
export type FrameMessage = z.infer<typeof FrameMessageSchema>;

/** What the page asked the frame, or undefined for anything else. */
export function readPageMessage(data: unknown): PageMessage | undefined {
  const read = PageMessageSchema.safeParse(data);
  return read.success ? read.data : undefined;
}

/** What the frame told the page, or undefined for anything else. */
export function readFrameMessage(data: unknown): FrameMessage | undefined {
  const read = FrameMessageSchema.safeParse(data);
  return read.success ? read.data : undefined;
}
