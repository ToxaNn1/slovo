import { implement } from '@orpc/server';
import { apiContract } from '@slovo/contracts/api';

import { actorOf, type Caller } from './admission';

/** What a request to the admin API carries before it is admitted. */
export interface AdminRequest {
  readonly headers: Headers;
  readonly resHeaders?: Headers;
  /** The IP address of the request's connection. */
  readonly ip: string;
}

/**
 * The procedures of the admin API for its parts to implement: each handler
 * runs after admission and reads its caller from the context (ADR 0198).
 */
export const adminImplementer = () =>
  implement(apiContract.admin).$context<AdminRequest & { caller: Caller }>();

/** Who writes a Безпека, alert or Account change, and why, for the Action log. */
export const writeOf = (caller: Caller, reason: string) => ({ who: actorOf(caller), reason });
