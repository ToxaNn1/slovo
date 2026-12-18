import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { describe, expect, it, onTestFinished } from 'vitest';

import {
  createTestDatabase,
  migrationsBefore,
  silentLogger,
  testDatabaseUrl,
} from '../test-support';
import { createDatabase } from './database';
import { migrateDatabase } from './migrate';

describe("the migration that drops the studio's stored IP addresses", () => {
  it('deletes every wrong-password record of the studio', async () => {
    const own = await createTestDatabase(testDatabaseUrl(), { migrate: false });
    onTestFinished(() => own.drop());
    const database = createDatabase(own.url, silentLogger);
    onTestFinished(() => database.close());
    await migrate(database.db, {
      migrationsFolder: migrationsBefore('_studio_sign_in_failures_purge'),
    });
    await database.db.execute(sql`
      insert into studio_sign_in_failures (ip, at) values
        ('203.0.113.7', now()), ('2001:db8::1', now() - interval '400 days')`);

    await migrateDatabase(own.url, silentLogger);

    const rows = await database.db.execute(sql`select ip from studio_sign_in_failures`);
    expect(rows.rows).toEqual([]);
  });
});
