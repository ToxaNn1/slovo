import type { FreestyleVideo } from '@slovo/contracts/studio';

/** The id of a free-style video's composition (#2256). */
export const FREESTYLE_COMPOSITION_ID = 'Freestyle';

/** The free-style composition's props as a plain record, the shape Remotion takes. */
export type FreestyleProps = Record<string, unknown> & { video: FreestyleVideo };

/**
 * What Remotion is given for a free-style video: only data. The module is
 * a string here and runs in the render browser alone, never in this process.
 */
export function freestyleInput(video: FreestyleVideo): {
  readonly id: string;
  readonly inputProps: FreestyleProps;
  readonly seconds: number;
} {
  return { id: FREESTYLE_COMPOSITION_ID, inputProps: { video }, seconds: video.seconds };
}
