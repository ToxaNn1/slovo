/** The empty room of a page, from the page's top. */
export interface ScrimHole {
  readonly top: number;
  readonly bottom: number;
}

/**
 * Where a page's scrim opens over the empty room `hole`: strong down to
 * `out`, gone from `out + fade` to `in`, and strong again from `in + fade`.
 * Both fades lie inside the room, so no text stands on one. Undefined when
 * the room is too low for both: the scrim stays whole.
 */
export function scrimBands(
  hole: ScrimHole | undefined,
  fade: number,
  round: (at: number) => number,
): { readonly out: number; readonly in: number } | undefined {
  if (hole === undefined || hole.bottom - hole.top < 2 * fade) return undefined;
  const out = round(hole.top);
  return { out, in: Math.max(out + fade, round(hole.bottom - fade)) };
}
