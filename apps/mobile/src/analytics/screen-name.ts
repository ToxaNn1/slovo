import { useSegments } from 'expo-router';

/** A route group's segment, such as `(home)`, which its screens' paths leave out. */
const group = /^\(.+\)$/;

/**
 * The screen on display named by its route, e.g. `/entry/[id]` (ADR 0068), as
 * its path reads: a route group leaves no segment, so `/categories` keeps its
 * name inside the Dashboard's stack.
 */
export function useScreenName(): string {
  return `/${useSegments()
    .filter((segment) => !group.test(segment))
    .join('/')}`;
}
