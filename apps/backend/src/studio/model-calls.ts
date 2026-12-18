/**
 * The kinds of the studio's paid model calls, as `studio_model_calls` logs
 * them, each with what it counts toward: a generation of the day and the
 * month's dollars, or the month's dollars alone. A call is admitted only
 * while what it counts toward has room.
 */
export const GUARD_OF = {
  generation: 'day-and-month',
  rewrite: 'day-and-month',
  freestyle: 'day-and-month',
  'post-pick': 'day-and-month',
  /** A group post's caption is no generation. */
  caption: 'month',
} as const satisfies Record<string, 'day-and-month' | 'month'>;

export type ModelCallKind = keyof typeof GUARD_OF;

/** What a call of a kind counts toward, so what must have room before it is made. */
export type ModelCallGuard = (typeof GUARD_OF)[ModelCallKind];

/** The kinds whose calls count as the day's generations. */
export const KINDS_OF_THE_DAY: readonly ModelCallKind[] = Object.keys(GUARD_OF)
  .filter((kind): kind is ModelCallKind => kind in GUARD_OF)
  .filter((kind) => GUARD_OF[kind] === 'day-and-month');
