/**
 * The state a Badge's mark draws (`XBadges`): not started, its shape in two
 * greys; in progress, the same with its face filled from the bottom by
 * `fraction` (above 0, below 1); earned, new («НОВА») until the reader opens it.
 */
export type BadgeMarkState =
  | { readonly kind: 'locked' }
  | { readonly kind: 'progress'; readonly fraction: number }
  | { readonly kind: 'earned'; readonly isNew: boolean };
