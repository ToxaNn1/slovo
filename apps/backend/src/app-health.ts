import type { Hono } from 'hono';

import { HEALTH_PATH, type AppEnv } from './app-env';
import type { Database } from './database/database';
import { migrationState, type MigrationState } from './database/migrate';

/**
 * For a host to tell a sick server: 503 until the database has answered with
 * every migration run, and 200 from then on without asking it again. Railway
 * probes a live server every 30 seconds and Neon bills the time the database is
 * awake, so a probe that asked it each time would never let it sleep. It names
 * the last migration run, nothing else.
 */
export function routeHealth(app: Hono<AppEnv>, database: Database) {
  let migrated: string | undefined;
  app.get(HEALTH_PATH, async (c) => {
    if (migrated !== undefined) return c.json({ status: 'ok', migration: migrated });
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
    migrated = state.last;
    return c.json({ status: 'ok', migration: migrated });
  });
}
