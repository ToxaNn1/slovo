import type { StudioProblem } from '../limits/studio-limits';
import type { RenderRow, Tx } from './render-subjects';

/** Where the finished videos sit in R2. */
const RENDERS_FOLDER = 'studio/renders/';

export const RENDER_ERRORS = {
  off: 'server render is off: render it in the browser',
  cap: 'the server minutes of this month are spent: render it in the browser',
  timeout: 'the server render took over 10 minutes',
  scenario: 'a Scenario is no longer rendered: make its video as a free-style video',
} as const;

/** Which Renders of a kind a list holds: those of the subjects named, or the newest up to a limit. */
export interface ListFilter {
  readonly subjects?: readonly string[];
  readonly limit?: number;
}

/** Where the video of a Render sits in R2. */
export const videoKey = (renderId: string) => `${RENDERS_FOLDER}${renderId}.mp4`;

/** Runs a write of the queue in a transaction, one at a time. */
export type Locked = <T>(work: (tx: Tx) => Promise<T>) => Promise<T>;

/** Tells the owner of the problems, one after another. */
export type Tell = (problems: readonly StudioProblem[]) => Promise<void>;

/** Moves the queue on. */
export type Advance = () => Promise<void>;

/** Ends the current attempt of a rendering row with its server time logged. */
export function spent(row: RenderRow, now: Date): number {
  const ms = row.startedAt === null ? 0 : Math.max(0, now.getTime() - row.startedAt.getTime());
  return (row.durationMs ?? 0) + ms;
}
