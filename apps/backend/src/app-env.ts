import type { HttpBindings } from '@hono/node-server';
import type { RequestIdVariables } from 'hono/request-id';
import type { Logger } from 'pino';

/** What the backend's own middleware sets on every request. */
export type AppVariables = RequestIdVariables & {
  logger: Logger;
  /** The IP address of the request's connection. */
  ip: string;
};

/** What the backend's Hono app knows of a request: Node's HTTP bindings and its own variables. */
export interface AppEnv {
  Bindings: HttpBindings;
  Variables: AppVariables;
}

/** The path of the health check, which Railway asks straight, past Cloudflare. */
export const HEALTH_PATH = '/health';
