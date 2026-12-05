import type { Answer } from '../retry';
import type { accountRequests } from './account-requests';

/** The Account's requests of the backend, for this Edition. */
export type AccountApi = ReturnType<typeof accountRequests>;

/** Makes a request, tried again by the rule: at most 3 times, with backoff and jitter. */
export type Retried = <A extends Answer>(call: () => Promise<A>) => Promise<A>;
