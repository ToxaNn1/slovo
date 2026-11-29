import { moduleBody, SHADOWED } from './freestyle-api';
import { functionPrototypes, lockConstructors } from './lock';

/** The props a module's `Video` is called with, every frame. */
export type VideoProps = Readonly<Record<string, unknown>>;

/** A module made into its `Video`, or why it could not be. */
export type Compiled =
  | { readonly ok: true; readonly Video: (props: VideoProps) => unknown }
  | { readonly ok: false; readonly error: string };

const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

/**
 * Makes a free-style module (#2256) into its `Video`. BROWSER ONLY: this
 * runs the module's top level, so it is called in the page's sandboxed
 * Player frame and in the render browser of `studio-render`, never in Node.
 * The module's function is strict and takes every name of `SHADOWED` as an
 * `undefined` parameter, on top of the backend's static check, and the
 * page's function constructors are locked first (`lockConstructors`).
 */
export function compileFreestyle(source: string): Compiled {
  try {
    lockConstructors(functionPrototypes());
    // The one place a module becomes code; the static check passed it before it was stored.
    // eslint-disable-next-line @typescript-eslint/no-implied-eval -- the runner's purpose, in a browser only
    const make = new Function(...SHADOWED, moduleBody(source));
    const Video: unknown = Reflect.apply(
      make,
      undefined,
      SHADOWED.map(() => undefined),
    );
    if (typeof Video !== 'function') {
      return { ok: false, error: 'the module declares no function Video' };
    }
    return { ok: true, Video: (props): unknown => Reflect.apply(Video, undefined, [props]) };
  } catch (cause) {
    return { ok: false, error: messageOf(cause) };
  }
}
