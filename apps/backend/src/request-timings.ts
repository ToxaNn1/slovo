/**
 * A request the backend answered, as the owner's performance numbers read it
 * (the p95 and the 5xx share of Якість and its alert): the method and the
 * pattern of the route that answered it, never the path itself, its query or
 * its client; its status; when it started and how long it took.
 */
export interface ServedRequest {
  /** The method and the route's pattern, e.g. `GET /:edition/c/:id`. */
  readonly route: string;
  readonly status: number;
  /** When the request came, in milliseconds since the epoch. */
  readonly startedAt: number;
  readonly ms: number;
}

/** Where the timings of served requests go: Sentry, or nowhere. A test gives a fake. */
export interface RequestTimings {
  served(request: ServedRequest): void;
}

/** The timings of a backend with no Sentry DSN: it sends nothing. */
export const noRequestTimings: RequestTimings = { served: () => undefined };
