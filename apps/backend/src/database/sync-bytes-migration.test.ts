import type { RecordsKept } from '@slovo/server-core';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { describe, expect, it, onTestFinished } from 'vitest';

import { createUserRecords } from '../sync/user-records';
import {
  createTestDatabase,
  migrationsBefore,
  silentLogger,
  testDatabaseUrl,
} from '../test-support';
import { createDatabase } from './database';
import { migrateDatabase } from './migrate';

const ACCOUNT = '00000000-0000-4000-8000-000000000001';

describe('the migration that keeps the bytes an Account keeps in Sync', () => {
  it('leaves the old code writing as before, and the first push counts what it kept', async () => {
    const own = await createTestDatabase(testDatabaseUrl(), { migrate: false });
    onTestFinished(() => own.drop());
    const database = createDatabase(own.url, silentLogger);
    onTestFinished(() => database.close());
    await migrate(database.db, { migrationsFolder: migrationsBefore('_sync_bytes') });
    await database.db.execute(sql`
      insert into accounts (id, email, name, email_verified, created_at, updated_at)
      values (${ACCOUNT}, 'a@mail.com', '', true, now(), now())`);

    await migrateDatabase(own.url, silentLogger);
    // The old code's writes name no new column, in both Editions.
    await database.db.execute(sql`
      insert into accounts (id, email, name, email_verified, created_at, updated_at)
      values ('00000000-0000-4000-8000-000000000002', 'b@mail.com', '', true, now(), now())`);
    await database.db.execute(sql`
      insert into user_records (account_id, edition_id, key, value, changed_at) values
        (${ACCOUNT}, 'uk', 'notes.a', '"aaaa"', '2026-01-01'),
        (${ACCOUNT}, 'en', 'notes.b', '{"b": 1}', '2026-01-01'),
        (${ACCOUNT}, 'uk', 'notes.gone', null, '2026-01-01')`);

    const seen: RecordsKept[] = [];
    const records = createUserRecords(database);
    const push = (value: string, changedAt: string) =>
      records.push(
        ACCOUNT,
        'uk',
        [{ key: 'notes.c', value, changedAt: new Date(changedAt) }],
        (kept) => {
          seen.push(kept);
          return undefined;
        },
        10,
      );
    await push('cc', '2026-02-01');
    await push('c', '2026-02-02');

    // "aaaa" and {"b": 1} as Postgres writes them, then "cc", then "c" in its place.
    expect(seen.map(({ bytes }) => bytes)).toEqual([
      { before: 14, after: 18 },
      { before: 18, after: 17 },
    ]);
  });
});
