import {
  countRequest,
  ipSubject,
  type Clock,
  type RateLimits,
  type RequestLimit,
  type TooManyRequests,
} from '@slovo/server-core';

/**
 * The CDN keeps a Patch for a minute, keyed by its URL (the Edition and the
 * device's content version), so most devices never reach the database; the
 * device revalidates it by its ETag each time. An edit reaches every device
 * within that minute, with no purge (ADR 0099).
 */
export const PATCH_CACHE_CONTROL = 'public, max-age=0, s-maxage=60';

/**
 * Every reader revalidates the snapshot: an unchanged version costs it a 304,
 * and a write reaches it on its next request, with no CDN copy to wait out.
 * The backend keeps the built bytes of each Edition per content version
 * (`createSnapshotBodies`).
 */
export const SNAPSHOT_CACHE_CONTROL = 'no-cache';

/**
 * The snapshots one IP address may read in an hour: the site's build, the
 * pack's build in CI and the content tools each read one per run, far under
 * it, while a loop of reads of every content table stops here. The route and
 * the API's handler count against the same key, each request once.
 */
const SNAPSHOT_LIMIT: RequestLimit = { requests: 60, windowSeconds: 60 * 60 };

/**
 * The Patches one IP address may read in an hour. The CDN answers most
 * devices, and each open app asks about four times an hour, so a school or a
 * mobile network behind one address stays far under it.
 */
const PATCH_LIMIT: RequestLimit = { requests: 3000, windowSeconds: 60 * 60 };

/**
 * The large Patches, those of a device far behind, one IP address may read in
 * an hour, counted beside `PATCH_LIMIT`. A device needs one and is up to date
 * after it, and the CDN keeps one for the devices of the same version.
 */
const LARGE_PATCH_LIMIT: RequestLimit = { requests: 120, windowSeconds: 60 * 60 };

/**
 * Takes one read of the snapshot from the IP address, or answers when it may
 * come again. A read the limit refuses counts nothing, so the contract's
 * handler can refuse the same request again to answer it.
 */
export function takeSnapshotRead(
  { rateLimits, clock }: { rateLimits: RateLimits; clock: Clock },
  ip: string,
): Promise<TooManyRequests | undefined> {
  return countRequest(rateLimits, snapshotKey(ip), SNAPSHOT_LIMIT, clock.now());
}

/** Gives a read taken back, for a request the contract's handler answers and counts itself. */
export function giveBackSnapshotRead({ rateLimits }: { rateLimits: RateLimits }, ip: string) {
  return rateLimits.giveBack(snapshotKey(ip), 1);
}

const snapshotKey = (ip: string) => `contentSnapshot:${ipSubject(ip)}`;

/** Takes one read of a Patch from the IP address, or answers when it may come again. */
export function takePatchRead(
  { rateLimits, clock }: { rateLimits: RateLimits; clock: Clock },
  ip: string,
): Promise<TooManyRequests | undefined> {
  return countRequest(rateLimits, `contentPatch:${ipSubject(ip)}`, PATCH_LIMIT, clock.now());
}

/** Takes one read of a large Patch from the IP address, or answers when it may come again. */
export function takeLargePatchRead(
  { rateLimits, clock }: { rateLimits: RateLimits; clock: Clock },
  ip: string,
): Promise<TooManyRequests | undefined> {
  return countRequest(
    rateLimits,
    `contentLargePatch:${ipSubject(ip)}`,
    LARGE_PATCH_LIMIT,
    clock.now(),
  );
}
