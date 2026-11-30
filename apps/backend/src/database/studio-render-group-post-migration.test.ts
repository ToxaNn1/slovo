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

describe('the migration that records the group post of a Render', () => {
  it('marks the Renders done before it as off and leaves the others without a post', async () => {
    const own = await createTestDatabase(testDatabaseUrl(), { migrate: false });
    onTestFinished(() => own.drop());
    const database = createDatabase(own.url, silentLogger);
    onTestFinished(() => database.close());
    await migrate(database.db, { migrationsFolder: migrationsBefore('_studio_render_group_post') });
    await database.db.execute(sql`
      insert into studio_generations (id, created_at, request, status) values
        ('00000000-0000-4000-8000-000000000001', now(), '{}', 'ready')`);
    await database.db.execute(sql`
      insert into studio_renders (id, generation_id, scenario, size, created_at, status) values
        ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-000000000001', 0, '9:16', now(), 'done'),
        ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-000000000001', 1, '9:16', now(), 'queued')`);

    await migrateDatabase(own.url, silentLogger);

    const rows = await database.db.execute<{ id: string; group_post: string | null }>(
      sql`select id, group_post from studio_renders order by id`,
    );
    expect(rows.rows).toEqual([
      { id: '00000000-0000-4000-8000-0000000000a1', group_post: 'off' },
      { id: '00000000-0000-4000-8000-0000000000a2', group_post: null },
    ]);
  });
});
