import { spawn } from 'node:child_process';
import { request as httpRequest } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Writable } from 'node:stream';

import { ValidationError } from '@slovo/contracts/api';
import { describeApi } from '@slovo/contracts/api-description';
import { sql } from 'drizzle-orm';
import { describe, expect, it, onTestFinished } from 'vitest';

import { ServerConfigSchema } from './config';
import { createDatabase } from './database/database';
import { migrateDatabase } from './database/migrate';
import { createLogger } from './logger';
import { startServer } from './server';
import {
  createTestDatabase,
  silentLogger,
  TEST_STUDIO_PASSWORD_HASH,
  testApp,
  testDatabaseUrl,
} from './test-support';

/** A database URL on which nothing listens, as when Postgres is down. */
const DOWN_DATABASE_URL = 'postgres://slovo:slovo@127.0.0.1:1/slovo';

/** Every variable the server needs, valid. */
const VALID_ENV = {
  DATABASE_URL: DOWN_DATABASE_URL,
  AUTH_SECRET: 'a-test-secret-that-is-at-least-32-characters',
};

/** Collects what a logger writes, one JSON object per line. */
function logLines() {
  const lines: Record<string, unknown>[] = [];
  const destination = new Writable({
    write(chunk: Buffer, _encoding, done) {
      lines.push(JSON.parse(chunk.toString()) as Record<string, unknown>);
      done();
    },
  });
  return { lines, logger: createLogger(destination) };
}

/** A promise a test settles by hand, to hold a request where it wants. */
function signal() {
  let fire: () => void = () => undefined;
  const fired = new Promise<void>((resolve) => {
    fire = resolve;
  });
  return { fire, fired };
}

/** Runs the backend's entry point with only the given environment. */
function runServer(env: Record<string, string>) {
  const child = spawn(process.execPath, ['--import', 'tsx', 'src/main.ts'], {
    cwd: new URL('..', import.meta.url),
    env: { PATH: process.env['PATH'] ?? '', ...env },
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
  child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
  const exited = new Promise<number | null>((resolve) => child.on('exit', resolve));
  onTestFinished(() => {
    child.kill();
  });
  const listening = new Promise<void>((resolve, reject) => {
    child.stdout.on('data', () => {
      if (stdout.includes('"msg":"listening"')) resolve();
    });
    void exited.then(() => {
      reject(new Error(`the server exited before listening: ${stderr}`));
    });
  });
  // Only a test that waits for the server to listen cares when it doesn't.
  listening.catch(() => undefined);
  return {
    child,
    exited,
    listening,
    output: () => ({ stdout, stderr }),
  };
}

describe('/health', () => {
  it('answers 200 when the database answers', async () => {
    const { request } = testApp();

    const response = await request('/health');

    expect(response.status).toBe(200);
  });

  it('answers 503 when the database is down', async () => {
    const database = createDatabase(DOWN_DATABASE_URL, silentLogger);
    onTestFinished(() => database.close());
    const { request } = testApp({ database });

    const response = await request('/health');

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: 'unavailable' });
  });

  it('names the last migration the database ran, and nothing else', async () => {
    const { request } = testApp();

    const response = await request('/health');

    expect(await response.json()).toEqual({
      status: 'ok',
      migration: expect.stringMatching(/^\d{4}_[a-z_]+$/) as unknown,
    });
  });

  it('answers 503 while the database has not run every migration', async () => {
    const own = await createTestDatabase(testDatabaseUrl(), { migrate: false });
    onTestFinished(() => own.drop());
    const database = createDatabase(own.url, silentLogger);
    onTestFinished(() => database.close());
    const { request } = testApp({ database });

    const response = await request('/health');

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: 'migrations pending', migration: null });
  });

  it('asks the database no more once it has answered, so a steady probe lets it sleep', async () => {
    const own = await createTestDatabase(testDatabaseUrl());
    onTestFinished(() => own.drop());
    const database = createDatabase(own.url, silentLogger);
    const { request } = testApp({ database });
    const first = await request('/health');
    expect(first.status).toBe(200);
    await database.close();

    const second = await request('/health');

    expect(second.status).toBe(200);
    expect(await second.json()).toEqual(await first.json());
  });

  it('asks the database again after a failed answer', async () => {
    const own = await createTestDatabase(testDatabaseUrl(), { migrate: false });
    onTestFinished(() => own.drop());
    const database = createDatabase(own.url, silentLogger);
    onTestFinished(() => database.close());
    const { request } = testApp({ database });
    expect((await request('/health')).status).toBe(503);
    await migrateDatabase(own.url, silentLogger);

    const response = await request('/health');

    expect(response.status).toBe(200);
  });
});

describe('a request', () => {
  it('keeps the x-request-id it brings, in the answer and in its log line', async () => {
    const { lines, logger } = logLines();
    const { request } = testApp({ logger });

    const response = await request('/health', { headers: { 'x-request-id': 'abc-123' } });

    expect(response.headers.get('x-request-id')).toBe('abc-123');
    expect(lines).toContainEqual(
      expect.objectContaining({ requestId: 'abc-123', path: '/health', status: 200 }),
    );
  });

  it('of a path that names an email is logged without the email', async () => {
    const { lines, logger } = logLines();
    const { request } = testApp({ logger });

    await request('/v1/admin/accounts/reader@example.com/delete', { method: 'POST' });
    await request('/v1/admin/people/some.one%40example.com/role', { method: 'PUT' });

    expect(lines.map(({ path }) => path)).toEqual(
      expect.arrayContaining([
        '/v1/admin/accounts/[email]/delete',
        '/v1/admin/people/[email]/role',
      ]),
    );
    expect(JSON.stringify(lines)).not.toContain('example.com');
  });

  it('with a body over 8 MB answers 413 PAYLOAD_TOO_LARGE, with no Session needed', async () => {
    const { request } = testApp();
    const email = `${'a'.repeat(8 * 1024 * 1024)}@mail.com`;

    const response = await request('/v1/account/sign-in-codes', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, editionId: 'uk' }),
    });

    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ code: 'PAYLOAD_TOO_LARGE' });
  });

  it.each([
    ['/v1/reports', 64 * 1024],
    ['/v1/reports/', 64 * 1024],
    ['/v1/collection-links', 64 * 1024],
    ['/v1/editions/uk/records', 5 * 1024 * 1024],
  ])(
    'to %s with a body over %d bytes answers 413, and is read with one under',
    async (path, max) => {
      const { request } = testApp();
      const send = (bytes: number) =>
        request(path, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify('a'.repeat(bytes - 2)),
        });

      expect((await send(max + 1)).status).toBe(413);
      expect([400, 401]).toContain((await send(max)).status);
    },
  );

  it('gets a new x-request-id when it brings none', async () => {
    const { request } = testApp();

    const first = await request('/health');
    const second = await request('/health');

    expect(first.headers.get('x-request-id')).toMatch(/\S/);
    expect(second.headers.get('x-request-id')).not.toBe(first.headers.get('x-request-id'));
  });
});

describe('an unexpected failure', () => {
  it('answers a bare 500 INTERNAL and logs its stack with the request id', async () => {
    const { lines, logger } = logLines();
    const database = createDatabase(DOWN_DATABASE_URL, silentLogger);
    onTestFinished(() => database.close());
    const { client } = testApp({ database, logger });

    const failure = client.content.latest({ editionId: 'uk', packFormat: 1 });

    await expect(failure).rejects.toMatchObject({ status: 500 });
    // The contract lists no such answer, so the client keeps its body as it came.
    const { data } = (await failure.catch((error: unknown) => error)) as {
      data: { body: unknown };
    };
    expect(data.body).toEqual({ code: 'INTERNAL' });
    const logged = lines.find((line) => line['msg'] === 'unexpected failure');
    expect(logged?.['requestId']).toMatch(/\S/);
    expect((logged?.['err'] as { stack?: string } | undefined)?.stack).toContain('\n    at ');
  });
});

describe('a request that came on no connection', () => {
  it('answers a bare 500 INTERNAL before any route runs, and logs why', async () => {
    const { lines, logger } = logLines();
    const { app } = testApp({ logger });

    // Node gives every request its connection, so only a request made in
    // process comes without one.
    const response = await app.request('/health');

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ code: 'INTERNAL' });
    const logged = lines.find((line) => line['msg'] === 'unexpected failure');
    expect((logged?.['err'] as { message?: string } | undefined)?.message).toBe(
      'the request came on no connection',
    );
  });
});

describe('an unknown address', () => {
  it('answers 404 NOT_FOUND, also under /v1', async () => {
    const { request } = testApp();

    const response = await request('/v1/editions/uk/words');

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ code: 'NOT_FOUND' });
  });
});

describe('/docs', () => {
  it('shows the API in a browser', async () => {
    const { request } = testApp();

    const response = await request('/docs');

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');
  });

  it('loads its viewer only as one exact version that the page checks by hash', async () => {
    const { request } = testApp();

    const html = await (await request('/docs')).text();
    const scripts = [...html.matchAll(/<script src="([^"]+)"([^>]*)>/g)];

    expect(scripts).toHaveLength(1);
    const [, src = '', rest = ''] = scripts[0] ?? [];
    expect(src).toMatch(
      /^https:\/\/cdn\.jsdelivr\.net\/npm\/@scalar\/api-reference@\d+\.\d+\.\d+\//,
    );
    expect(rest).toMatch(/integrity="sha384-[A-Za-z0-9+/]+={0,2}"/);
    expect(rest).toContain('crossorigin="anonymous"');
  });

  it("serves the contract's description, which the repo commits, with the server it is read from", async () => {
    const { request } = testApp();

    const response = await request('/docs/openapi.json');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ...(await describeApi()),
      servers: [{ url: 'http://backend.test/' }],
    });
  });

  it('describes no admin procedure on a production server, and the public ones still', async () => {
    const { request } = testApp({ apiDocs: 'public' });

    const response = await request('/docs/openapi.json');

    const paths = Object.keys(((await response.json()) as { paths: object }).paths);
    expect(paths.filter((path) => path.startsWith('/v1/admin'))).toEqual([]);
    expect(paths).toContain('/v1/editions/{editionId}/records');
  });

  it('reads a production environment as a server that describes no admin procedure', () => {
    const production = ServerConfigSchema.parse({
      ...VALID_ENV,
      NODE_ENV: 'production',
      ZEPTOMAIL_TOKEN: 'a-send-mail-token',
      MAIL_FROM: 'no-reply@example.com',
      MEDIA_BASE: 'https://media.example.com',
      R2_ACCOUNT_ID: 'account',
      R2_BUCKET: 'media',
      R2_ACCESS_KEY_ID: 'key',
      R2_SECRET_ACCESS_KEY: 'secret',
      TRUSTED_PROXY_HOPS: '1',
    });

    expect(production.apiDocs).toBe('public');
    expect(ServerConfigSchema.parse(VALID_ENV).apiDocs).toBe('full');
  });
});

describe('the logs', () => {
  it('carry no email, code or token, at the top of a line or two levels down', () => {
    const { lines, logger } = logLines();

    logger.info({
      email: 'anna@mail.com',
      code: '123456',
      token: 'secret-token',
      account: { email: 'anna@mail.com', token: 'secret-token' },
      headers: { authorization: 'Bearer secret-token' },
      ctx: { user: { email: 'anna@mail.com', code: '123456', token: 'secret-token' } },
    });

    const written = JSON.stringify(lines);
    expect(written).not.toContain('anna@mail.com');
    expect(written).not.toContain('123456');
    expect(written).not.toContain('secret-token');
  });

  it('carry no value of a failed query: its text and the error code instead', async () => {
    const own = await createTestDatabase(testDatabaseUrl());
    onTestFinished(() => own.drop());
    const database = createDatabase(own.url, silentLogger);
    onTestFinished(() => database.close());
    // Postgres refuses every window of a limit, and its detail quotes the row.
    await database.db.execute(
      sql`alter table rate_limits add constraint refuses_windows check (false)`,
    );
    const { lines, logger } = logLines();
    const { client } = testApp({ database, logger });

    const failure = client.account.requestCode({ email: 'anna@mail.com', editionId: 'uk' });

    await expect(failure).rejects.toMatchObject({ status: 500 });
    expect(JSON.stringify(lines)).not.toContain('anna@mail.com');
    const logged = lines.find((line) => line['msg'] === 'unexpected failure');
    expect(logged?.['err']).toMatchObject({
      query: expect.stringContaining('insert into "rate_limits"') as unknown,
      cause: { errorCode: '23514', constraint: 'refuses_windows' },
    });
  });

  it("keep a logged error's code, which names its kind", () => {
    const { lines, logger } = logLines();

    logger.warn({ err: Object.assign(new Error('refused'), { code: 'ECONNREFUSED' }) });

    expect(lines[0]?.['err']).toMatchObject({ errorCode: 'ECONNREFUSED' });
  });

  it('keep the code of an error, and of what it quotes, that names its kind', () => {
    const { lines, logger } = logLines();

    logger.warn({
      err: Object.assign(new Error('fetch failed'), {
        reason: { code: 'ECONNREFUSED' },
        response: { status: 502, body: { code: 'WRONG_CODE' } },
        issues: [{ code: 'too_small' }],
      }),
      upstream: { code: 503 },
    });

    expect(lines[0]).toMatchObject({
      upstream: { code: 503 },
      err: {
        reason: { code: 'ECONNREFUSED' },
        response: { body: { code: 'WRONG_CODE' } },
        issues: [{ code: 'too_small' }],
      },
    });
  });

  it('hide the Sign-in code of a sign-in request body, in a line and in an error', () => {
    const { lines, logger } = logLines();

    logger.info({ input: { email: 'anna@mail.com', code: '123456' } });
    logger.error({
      err: Object.assign(new Error('sign-in failed'), {
        body: { code: '654321', factor: 'email' },
        data: { code: 987654 },
      }),
    });

    const written = JSON.stringify(lines);
    for (const code of ['123456', '654321', '987654']) expect(written).not.toContain(code);
    expect(lines).toMatchObject([
      { input: { code: '[redacted]' } },
      { err: { body: { code: '[redacted]' }, data: { code: '[redacted]' } } },
    ]);
  });

  it('carry no email, code or token at any depth of a line', () => {
    const { lines, logger } = logLines();

    logger.info({
      a: { b: { c: { email: 'anna@mail.com', idToken: 'abc', code: '123456' } } },
      list: [{ d: { e: { authorization: 'Bearer secret-token' } } }],
    });

    const written = JSON.stringify(lines);
    for (const personal of ['anna@mail.com', 'abc', '123456', 'secret-token']) {
      expect(written).not.toContain(personal);
    }
  });

  it("scrub the inner errors of an AggregateError as they scrub the error's own", () => {
    const { lines, logger } = logLines();

    logger.error({
      err: new AggregateError([new Error('anna@mail.com sent 123456')], 'many failed'),
    });

    expect(JSON.stringify(lines)).not.toMatch(/anna@mail\.com|123456/);
    expect(lines[0]?.['err']).toMatchObject({
      message: 'many failed',
      errors: [{ message: '[email] sent [code]' }],
    });
  });

  it("scrub an error's other fields and redact them down any chain of causes", () => {
    const { lines, logger } = logLines();
    const deepest = Object.assign(new Error('deepest'), { email: 'anna@mail.com' });
    const middle = new Error('middle', { cause: deepest });

    logger.error({
      err: Object.assign(new Error('boom', { cause: middle }), {
        detail: 'sent to anna@mail.com',
        idToken: 'abc',
        response: { body: { code: '123456' }, headers: { authorization: 'Bearer secret-token' } },
      }),
    });

    const written = JSON.stringify(lines);
    for (const personal of ['anna@mail.com', 'abc', '123456', 'secret-token']) {
      expect(written).not.toContain(personal);
    }
    expect(lines[0]?.['err']).toMatchObject({
      message: 'boom',
      detail: 'sent to [email]',
      cause: { message: 'middle', cause: { message: 'deepest', email: '[redacted]' } },
    });
  });

  it('show a thrown string scrubbed, and a thrown object only by its kind', () => {
    const { lines, logger } = logLines();

    logger.error({ err: 'string anna@mail.com 123456' });
    logger.error({ err: { email: 'anna@mail.com', note: 'anna@mail.com' } });
    logger.error({ err: new Error('wrapped', { cause: 'from anna@mail.com' }) });

    expect(JSON.stringify(lines)).not.toMatch(/anna@mail\.com|123456/);
    expect(lines.map((line) => line['err'])).toMatchObject([
      { type: 'NonError', message: 'string [email] [code]' },
      { type: 'NonError', message: 'object' },
      { message: 'wrapped', cause: { type: 'NonError', message: 'from [email]' } },
    ]);
  });

  it('leave out the value that broke a contract, and all but the first items of a list', () => {
    const { lines, logger } = logLines();
    const issues = Array.from({ length: 60 }, (_, index) => ({
      message: `issue ${String(index)}`,
    }));

    logger.error({
      err: new Error('output', {
        cause: new ValidationError({ message: 'invalid', issues, data: { key: 'a value' } }),
      }),
    });

    expect(JSON.stringify(lines)).not.toContain('a value');
    expect(lines[0]).toMatchObject({
      err: { cause: { message: 'invalid', issues: issues.slice(0, 50) } },
    });
  });

  it('scrub an email a URL quotes, percent-encoded', () => {
    const { lines, logger } = logLines();

    logger.warn({ err: new Error('GET /check?e=anna%40mail.com failed') });

    expect(JSON.stringify(lines)).not.toContain('anna%40mail.com');
    expect(lines[0]?.['err']).toMatchObject({ message: 'GET /check?e=[email] failed' });
  });
});

// Starting the entry point loads TypeScript through tsx, which takes seconds on
// a busy machine.
describe('the server', { timeout: 30_000 }, () => {
  it('refuses to start without a required variable, naming it', async () => {
    const { DATABASE_URL: _missing, ...env } = VALID_ENV;
    const server = runServer(env);

    expect(await server.exited).toBe(1);
    expect(server.output().stderr).toContain('DATABASE_URL');
  });

  it('refuses to start with a wrong variable, naming it', async () => {
    const server = runServer({ ...VALID_ENV, AUTH_SECRET: 'short' });

    expect(await server.exited).toBe(1);
    expect(server.output().stderr).toContain('AUTH_SECRET');
  });

  it('refuses to start with the AUTH_SECRET of .env.example, which anyone can read', async () => {
    const example = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
    const secret = /^AUTH_SECRET=(.*)$/m.exec(example)?.[1];
    expect(secret).toBeDefined();
    const server = runServer({ ...VALID_ENV, AUTH_SECRET: secret ?? '' });

    expect(await server.exited).toBe(1);
    expect(server.output().stderr).toContain('AUTH_SECRET: is the example value');
  });

  it('refuses to start with a VAULT_KEY that is not 32 bytes in base64, or is the AUTH_SECRET', async () => {
    const short = runServer({ ...VALID_ENV, VAULT_KEY: Buffer.alloc(16).toString('base64') });
    const secret = randomBytes(32).toString('base64');
    const same = runServer({ ...VALID_ENV, AUTH_SECRET: secret, VAULT_KEY: secret });

    expect(await short.exited).toBe(1);
    expect(short.output().stderr).toContain('VAULT_KEY: must be 32 bytes in base64');
    expect(await same.exited).toBe(1);
    expect(same.output().stderr).toContain('VAULT_KEY: must not be the AUTH_SECRET');
  });

  it('refuses to start in production without its ZeptoMail token and sender, naming each', async () => {
    const server = runServer({ ...VALID_ENV, NODE_ENV: 'production' });

    expect(await server.exited).toBe(1);
    for (const name of ['ZEPTOMAIL_TOKEN', 'MAIL_FROM']) {
      expect(server.output().stderr).toContain(`${name}: is not set`);
    }
  });

  it('refuses to start in production without its Media Store, naming each variable', async () => {
    const server = runServer({ ...VALID_ENV, NODE_ENV: 'production' });

    expect(await server.exited).toBe(1);
    for (const name of [
      'MEDIA_BASE',
      'R2_ACCOUNT_ID',
      'R2_BUCKET',
      'R2_ACCESS_KEY_ID',
      'R2_SECRET_ACCESS_KEY',
    ]) {
      expect(server.output().stderr).toContain(`${name}: is not set`);
    }
  });

  it('refuses to start with only some of the R2 variables, naming the rest', async () => {
    const server = runServer({ ...VALID_ENV, R2_BUCKET: 'media' });

    expect(await server.exited).toBe(1);
    expect(server.output().stderr).toContain('R2_ACCOUNT_ID: is not set');
    expect(server.output().stderr).not.toContain('R2_BUCKET');
  });

  it('refuses to start with only some of the Sign in with Apple key, naming the rest', async () => {
    const server = runServer({ ...VALID_ENV, APPLE_KEY_ID: 'KEY1234567' });

    expect(await server.exited).toBe(1);
    expect(server.output().stderr).toContain('APPLE_TEAM_ID: is not set');
    expect(server.output().stderr).toContain('APPLE_PRIVATE_KEY: is not set');
    expect(server.output().stderr).not.toContain('APPLE_KEY_ID');
  });

  it('starts in production with its ZeptoMail token, sender and Media Store', async () => {
    const server = runServer({
      ...VALID_ENV,
      DATABASE_URL: testDatabaseUrl(),
      PORT: '0',
      NODE_ENV: 'production',
      ZEPTOMAIL_TOKEN: 'a-send-mail-token',
      MAIL_FROM: 'no-reply@example.com',
      MEDIA_BASE: 'https://media.example.com',
      R2_ACCOUNT_ID: 'account',
      R2_BUCKET: 'media',
      R2_ACCESS_KEY_ID: 'key',
      R2_SECRET_ACCESS_KEY: 'secret',
      TRUSTED_PROXY_HOPS: '1',
    });

    await server.listening;
  });

  it('refuses to start with an http:// ZEPTOMAIL_API_URL, which would send the token in the clear, naming it', async () => {
    const server = runServer({
      ...VALID_ENV,
      ZEPTOMAIL_API_URL: 'http://api.zeptomail.eu/v1.1/email',
    });

    expect(await server.exited).toBe(1);
    expect(server.output().stderr).toContain('ZEPTOMAIL_API_URL: must be an https:// URL');
  });

  it('starts with no SENTRY_DSN, as .env.example gives it, and then reports nothing', async () => {
    const server = runServer({
      ...VALID_ENV,
      DATABASE_URL: testDatabaseUrl(),
      PORT: '0',
      SENTRY_DSN: '',
    });

    await server.listening;
  });

  it('refuses to start with a SENTRY_DSN that is no URL, naming it', async () => {
    const server = runServer({ ...VALID_ENV, SENTRY_DSN: 'not-a-dsn' });

    expect(await server.exited).toBe(1);
    expect(server.output().stderr).toContain('SENTRY_DSN');
  });

  it('refuses to start with an http:// SENTRY_DSN, which would send its reports in the clear, naming it', async () => {
    const server = runServer({
      ...VALID_ENV,
      SENTRY_DSN: 'http://public-key@o1.ingest.sentry.io/1',
    });

    expect(await server.exited).toBe(1);
    expect(server.output().stderr).toContain('SENTRY_DSN: must be an https:// Sentry DSN');
  });

  it('refuses to start with a TRUSTED_PROXY_HOPS that is not a whole number of 0 or more, naming it', async () => {
    const server = runServer({ ...VALID_ENV, TRUSTED_PROXY_HOPS: '-1' });

    expect(await server.exited).toBe(1);
    expect(server.output().stderr).toContain('TRUSTED_PROXY_HOPS:');
  });

  it('refuses to start with a TRUSTED_PROXY_HOPS above 2, the hops of Cloudflare and Railway, naming it', async () => {
    const server = runServer({ ...VALID_ENV, TRUSTED_PROXY_HOPS: '3' });

    expect(await server.exited).toBe(1);
    expect(server.output().stderr).toContain('TRUSTED_PROXY_HOPS: must be 2 or less');
  });

  it('refuses to start with an EDGE_SECRET but not two trusted proxy hops, naming it', async () => {
    const server = runServer({
      ...VALID_ENV,
      TRUSTED_PROXY_HOPS: '1',
      EDGE_SECRET: 'a'.repeat(32),
    });

    expect(await server.exited).toBe(1);
    expect(server.output().stderr).toContain('EDGE_SECRET: needs TRUSTED_PROXY_HOPS=2');
  });

  it('refuses to start on Railway with NODE_ENV unset, naming it', async () => {
    const server = runServer({ ...VALID_ENV, RAILWAY_DEPLOYMENT_ID: 'deployment-1' });

    expect(await server.exited).toBe(1);
    expect(server.output().stderr).toContain('NODE_ENV: is not set');
  });

  it('stops on SIGTERM', async () => {
    const server = runServer({ ...VALID_ENV, DATABASE_URL: testDatabaseUrl(), PORT: '0' });
    await server.listening;

    server.child.kill('SIGTERM');

    expect(await server.exited).toBe(0);
    expect(server.output().stdout).toContain('"msg":"stopped"');
  });

  it('finishes the requests in flight when it stops, then closes the pool', async () => {
    const database = createDatabase(testDatabaseUrl(), silentLogger);
    const started = signal();
    const answered = signal();
    const { app } = testApp({
      database: {
        ...database,
        ping: async () => {
          started.fire();
          await answered.fired;
          await database.ping();
        },
      },
    });
    const server = await startServer({ app, database, port: 0 });

    const inFlight = fetch(`http://localhost:${String(server.port)}/health`);
    await started.fired;
    const stopped = server.stop();
    answered.fire();

    expect((await inFlight).status).toBe(200);
    await stopped;
    await expect(database.ping()).rejects.toThrow();
    await expect(fetch(`http://localhost:${String(server.port)}/health`)).rejects.toThrow();
  });
});

describe('the production checks', () => {
  const production = {
    ...VALID_ENV,
    NODE_ENV: 'production',
    ZEPTOMAIL_TOKEN: 'a-send-mail-token',
    MAIL_FROM: 'no-reply@example.com',
    MEDIA_BASE: 'https://media.example.com',
    R2_ACCOUNT_ID: 'account',
    R2_BUCKET: 'media',
    R2_ACCESS_KEY_ID: 'key',
    R2_SECRET_ACCESS_KEY: 'secret',
  };
  const problemsOf = (env: Record<string, string>) =>
    ServerConfigSchema.safeParse(env).error?.issues.map(
      ({ path, message }) => `${path.join('.')}: ${message}`,
    ) ?? [];

  it('refuse two trusted hops without an EDGE_SECRET, which would trust a forged X-Forwarded-For', () => {
    expect(problemsOf({ ...production, TRUSTED_PROXY_HOPS: '2' })).toEqual([
      'EDGE_SECRET: must be set in production with TRUSTED_PROXY_HOPS=2',
    ]);
    expect(
      problemsOf({ ...production, TRUSTED_PROXY_HOPS: '2', EDGE_SECRET: 'a'.repeat(32) }),
    ).toEqual([]);
    expect(problemsOf({ ...production, TRUSTED_PROXY_HOPS: '1' })).toEqual([]);
  });

  it('fail closed on Railway: any RAILWAY_* variable needs NODE_ENV set', () => {
    for (const name of ['RAILWAY_DEPLOYMENT_ID', 'RAILWAY_PROJECT_ID', 'RAILWAY_ENVIRONMENT_ID']) {
      expect(problemsOf({ ...VALID_ENV, [name]: 'railway-id' })).toEqual([
        'NODE_ENV: must be set on Railway',
      ]);
      expect(problemsOf({ ...VALID_ENV, [name]: 'railway-id', NODE_ENV: 'development' })).toEqual(
        [],
      );
    }
  });

  it('leave a local run with NODE_ENV unset as development', () => {
    expect(problemsOf({ ...VALID_ENV, RAILWAY_DEPLOYMENT_ID: '' })).toEqual([]);
  });
});

describe('the Sign in with Apple key', () => {
  const key = { APPLE_TEAM_ID: 'TEAM123456', APPLE_KEY_ID: 'KEY1234567', APPLE_PRIVATE_KEY: 'pem' };

  it('is read whole, as the revoker takes it', () => {
    expect(ServerConfigSchema.parse({ ...VALID_ENV, ...key }).appleKey).toEqual({
      teamId: 'TEAM123456',
      keyId: 'KEY1234567',
      privateKey: 'pem',
    });
  });

  it('is none while its variables are unset or empty', () => {
    expect(ServerConfigSchema.parse(VALID_ENV).appleKey).toBeUndefined();
    expect(
      ServerConfigSchema.parse({
        ...VALID_ENV,
        APPLE_TEAM_ID: '',
        APPLE_KEY_ID: '',
        APPLE_PRIVATE_KEY: '',
      }).appleKey,
    ).toBeUndefined();
  });
});

describe('the variables documents', () => {
  const variables = Object.keys(ServerConfigSchema.in.shape).sort();

  it('.env.example names every variable the server reads, and no other', () => {
    const example = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
    const named = [...example.matchAll(/^(?:# )?([A-Z][A-Z0-9_]*)=/gm)].map((match) => match[1]);

    expect(named.sort()).toEqual(variables);
  });

  it("the deployment's document gives every variable the server reads, and no other", () => {
    const deployment = readFileSync(new URL('../../../docs/deploy.md', import.meta.url), 'utf8');
    const named = [...deployment.matchAll(/^\| `([A-Z][A-Z0-9_]*)` +\|/gm)].map(
      (match) => match[1],
    );

    expect(named.sort()).toEqual(variables);
  });
});

/** What a production backend needs to start, with the studio's variables set too. */
const PRODUCTION_WITH_STUDIO = {
  ...VALID_ENV,
  PORT: '0',
  NODE_ENV: 'production',
  ZEPTOMAIL_TOKEN: 'a-send-mail-token',
  MAIL_FROM: 'no-reply@example.com',
  MEDIA_BASE: 'https://media.example.com',
  R2_ACCOUNT_ID: 'account',
  R2_BUCKET: 'media',
  R2_ACCESS_KEY_ID: 'key',
  R2_SECRET_ACCESS_KEY: 'secret',
  TRUSTED_PROXY_HOPS: '1',
  STUDIO_PASSWORD_HASH: TEST_STUDIO_PASSWORD_HASH,
  STUDIO_ANTHROPIC_API_KEY: 'a-studio-key',
};

/** The status a running backend answers a request to the studio's host with. */
async function studioStatus(
  server: ReturnType<typeof runServer>,
  method: string,
  path: string,
): Promise<number | undefined> {
  await server.listening;
  const port = /"port":(\d+)/.exec(server.output().stdout)?.[1];
  return new Promise((resolve, reject) => {
    const request = httpRequest(
      { port: Number(port), path, method, headers: { host: 'studio.slovoapp.org' } },
      (response) => {
        response.resume();
        resolve(response.statusCode);
      },
    );
    request.on('error', reject);
    request.end();
  });
}

describe('the studio switch of the running backend', () => {
  it('mounts no studio in production, though its variables are set: its pages and render callback answer 404', async () => {
    const server = runServer({ ...PRODUCTION_WITH_STUDIO, DATABASE_URL: testDatabaseUrl() });

    expect(await studioStatus(server, 'GET', '/')).toBe(404);
    expect(await studioStatus(server, 'POST', '/api/render-callback')).toBe(404);
    expect(await studioStatus(server, 'POST', '/api/session')).toBe(404);
  });

  it('mounts the studio in production only when STUDIO_ENABLED says so', async () => {
    const server = runServer({
      ...PRODUCTION_WITH_STUDIO,
      DATABASE_URL: testDatabaseUrl(),
      STUDIO_ENABLED: 'true',
    });

    // The studio's own guard refuses a write without its header: it is mounted.
    expect(await studioStatus(server, 'POST', '/api/render-callback')).toBe(403);
  });

  it('mounts the studio in development', async () => {
    const server = runServer({
      ...PRODUCTION_WITH_STUDIO,
      DATABASE_URL: testDatabaseUrl(),
      NODE_ENV: 'development',
    });

    // The studio's own guard refuses a write without its header: it is mounted.
    expect(await studioStatus(server, 'POST', '/api/render-callback')).toBe(403);
  });
});

describe('the test harness', () => {
  it('asks to start Docker when Postgres is not reachable', async () => {
    await expect(createTestDatabase(DOWN_DATABASE_URL)).rejects.toThrow(/Start Docker Desktop/);
  });
});

describe('the studio variables', () => {
  const studio = {
    STUDIO_PASSWORD_HASH: TEST_STUDIO_PASSWORD_HASH,
    STUDIO_ANTHROPIC_API_KEY: 'a-studio-key',
  };
  const issues = (env: Record<string, string>) =>
    ServerConfigSchema.safeParse({ ...VALID_ENV, ...env }).error?.issues.map(({ path }) =>
      path.join('.'),
    );

  it('leave the studio off while every one is unset or empty', () => {
    expect(ServerConfigSchema.parse(VALID_ENV).studio).toBeUndefined();
    expect(
      ServerConfigSchema.parse({ ...VALID_ENV, STUDIO_PASSWORD_HASH: '', STUDIO_HOST: '' }).studio,
    ).toBeUndefined();
  });

  it('turn it on with the hash and the key, on studio.slovoapp.org, rendering in the browser', () => {
    expect(ServerConfigSchema.parse({ ...VALID_ENV, ...studio }).studio).toEqual({
      host: 'studio.slovoapp.org',
      passwordHash: TEST_STUDIO_PASSWORD_HASH,
      anthropicKey: 'a-studio-key',
      telegramGroupId: undefined,
      render: undefined,
    });
  });

  it('take the render service with its secret', () => {
    const render = {
      STUDIO_RENDER_URL: 'https://render.test',
      STUDIO_RENDER_SECRET: 'x'.repeat(32),
    };
    expect(ServerConfigSchema.parse({ ...VALID_ENV, ...studio, ...render }).studio?.render).toEqual(
      {
        url: 'https://render.test',
        secret: 'x'.repeat(32),
      },
    );
  });

  it('stay off in production unless STUDIO_ENABLED is true', () => {
    const production = PRODUCTION_WITH_STUDIO;
    expect(ServerConfigSchema.parse(production).studio).toBeUndefined();
    expect(
      ServerConfigSchema.parse({ ...production, STUDIO_ENABLED: 'false' }).studio,
    ).toBeUndefined();
    expect(
      ServerConfigSchema.parse({ ...production, STUDIO_ENABLED: 'true' }).studio,
    ).toBeDefined();
  });

  it('are off in development and tests when STUDIO_ENABLED is false', () => {
    expect(
      ServerConfigSchema.parse({ ...VALID_ENV, ...studio, STUDIO_ENABLED: 'false' }).studio,
    ).toBeUndefined();
    expect(
      ServerConfigSchema.parse({ ...VALID_ENV, ...studio, NODE_ENV: 'test', STUDIO_ENABLED: '' })
        .studio,
    ).toBeDefined();
  });

  it('refuse a STUDIO_ENABLED that is neither true nor false', () => {
    expect(issues({ ...studio, STUDIO_ENABLED: 'yes' })).toEqual(['STUDIO_ENABLED']);
  });

  it('refuse a half-set studio', () => {
    expect(issues({ STUDIO_ANTHROPIC_API_KEY: 'k' })).toEqual(['STUDIO_PASSWORD_HASH']);
    expect(issues({ STUDIO_PASSWORD_HASH: TEST_STUDIO_PASSWORD_HASH })).toEqual([
      'STUDIO_ANTHROPIC_API_KEY',
    ]);
    expect(issues({ ...studio, STUDIO_RENDER_URL: 'https://render.test' })).toEqual([
      'STUDIO_RENDER_SECRET',
    ]);
    expect(issues({ ...studio, STUDIO_PASSWORD_HASH: 'plain password' })).toEqual([
      'STUDIO_PASSWORD_HASH',
    ]);
  });
});
