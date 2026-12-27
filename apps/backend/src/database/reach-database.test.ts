import { connect, createServer } from 'node:net';

import { sql } from 'drizzle-orm';
import { describe, expect, it, onTestFinished } from 'vitest';

import { silentLogger, testDatabaseUrl } from '../test-support';
import { createDatabase } from './database';
import { reachDatabase } from './reach-database';

/** The test database behind a door that drops the first `drops` connections. */
async function databaseDropping(drops: number) {
  const target = new URL(testDatabaseUrl());
  let connections = 0;
  const server = createServer((client) => {
    connections += 1;
    client.on('error', () => undefined);
    if (connections <= drops) {
      client.destroy();
      return;
    }
    const upstream = connect(Number(target.port), target.hostname);
    upstream.on('error', () => client.destroy());
    client.pipe(upstream);
    upstream.pipe(client);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('the door has no port');
  const url = new URL(target);
  url.hostname = '127.0.0.1';
  url.port = String(address.port);
  const database = createDatabase(url.toString(), silentLogger);
  onTestFinished(async () => {
    await database.close();
    server.close();
  });
  const waits: number[] = [];
  return {
    database,
    waits,
    connections: () => connections,
    reach: () =>
      reachDatabase(database, silentLogger, (ms) => {
        waits.push(ms);
        return Promise.resolve();
      }),
  };
}

describe('reachDatabase', () => {
  it('asks once when the database answers, and leaves the connection to the first query', async () => {
    const door = await databaseDropping(0);

    await door.reach();
    await door.database.db.execute(sql`select 1`);

    expect(door.connections()).toBe(1);
    expect(door.waits).toEqual([]);
  });

  it('asks again after a pause when the first connections fail', async () => {
    const door = await databaseDropping(2);

    await door.reach();

    expect(door.connections()).toBe(3);
    expect(door.waits).toHaveLength(2);
    expect(door.waits.every((ms) => ms > 0)).toBe(true);
    await expect(door.database.db.execute(sql`select 1 as one`)).resolves.toMatchObject({
      rows: [{ one: 1 }],
    });
  });

  it('fails with the last error when no attempt reaches the database', async () => {
    const door = await databaseDropping(Infinity);

    await expect(door.reach()).rejects.toThrow(/ECONNRESET|Connection terminated/);

    expect(door.connections()).toBe(3);
    expect(door.waits).toHaveLength(2);
  });
});
