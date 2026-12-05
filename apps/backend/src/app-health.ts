import type { Hono } from 'hono';

import { HEALTH_PATH, type AppEnv } from './app-env';
import type { Database } from './database/database';
import { migrationState, type MigrationState } from './database/migrate';

/**
 * For a host to tell a sick server: 503 while the database doesn't answer
 * or hasn't run every migration. It names the last migration run, nothing else.
 */
export function routeHealth(app: Hono<AppEnv>, database: Database) {
  app.get(HEALTH_PATH, async (c) => {
    let state: MigrationState;
    try {
      await database.ping();
      state = await migrationState(database);
    } catch (error) {
      c.var.logger.warn({ err: error }, 'the database does not answer');
      return c.json({ status: 'unavailable' }, 503);
    }
    if (state.status === 'pending') {
      return c.json({ status: 'migrations pending', migration: state.last }, 503);
    }
    return c.json({ status: 'ok', migration: state.last });
  });
}
