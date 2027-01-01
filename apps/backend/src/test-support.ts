/**
 * The harness of the backend's tests (spec #333, seam 2), which Vitest runs before
 * every test file (`setupFiles`). It gives each test file a fresh database of
 * its own, so the files run side by side, and each test one clock: the system
 * time, frozen when the test starts, which both better-auth and the backend's
 * `Clock` read and only `passTime` moves.
 */
import { memoryMediaStore } from './media/media-store';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer, connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { HttpBindings } from '@hono/node-server';
import { createApiClient, type ContentSnapshot } from '@slovo/contracts/api';
import type {
  EasBuild,
  Milestone,
  PullRequest,
  RecentCiRun,
  Release,
} from '@slovo/contracts/admin-api';
import { ADMIN_SESSION_COOKIE, ADMIN_WRITE_HEADER } from '@slovo/contracts/admin-api';
import type { AppConfig, EditionConfig } from '@slovo/contracts';
import { ukrainianFolder, ukrainianSnapshot } from '@slovo/language-pack/test-support';
import {
  EDITIONS_DIR,
  editionFiles,
  FEED_BACKGROUNDS_DIR,
  FEED_MUSIC_DIR,
  FONTS_DIR,
  WORD_FONTS_DIR,
  openAppConfig,
  REPO_DIR,
} from '@slovo/language-pack/edition';
import {
  createOwnerChecks,
  systemClock,
  totpOf,
  type AdminAccess,
  type AdminRole,
  type Alert,
  type Alerts,
  type AppleIdentity,
  type AppleRevocation,
  type AppleRevoker,
  type AppleVerifier,
  type EasSource,
  type Edition,
  type GitHubSource,
  type GoogleIdentity,
  type GoogleVerifier,
  type Mail,
  type Mailer,
  type Random,
  type SentryAlertRead,
  type SentryRead,
  type SentryReader,
  type SentryWindow,
  type UsagePort,
  type ServiceVault,
} from '@slovo/server-core';
import { eq, sql } from 'drizzle-orm';
import pg from 'pg';
import { pino, type Logger } from 'pino';
import { afterAll, afterEach, beforeAll, beforeEach, onTestFinished, vi } from 'vitest';
import { z } from 'zod';

import { keptSignInCode } from './account/authenticator';
import type { CommandDeps } from './admin/admin-command';
import { createAdminStore, hmacSha1 } from './admin/admin-store';
import { createOwnerCheckStore } from './admin/owner-check-store';
import { createApp } from './app';
import type { ApiDocs } from './app-dependencies';
import { deleteCollectionLink } from './collection-links/collection-link-delete';
import { createDatabase, type Database } from './database/database';
import { migrateDatabase } from './database/migrate';
import { newBatch } from './content/batch';
import { createMediaRows } from './content/media-rows';
import { createContentStore } from './content/content-store';
import { accounts, contentBatches, contentWords, sessions, signInMethods } from './database/schema';
import { readEditions } from './edition/edition-folders';
import { createEditions } from './edition/editions';
import { systemRandom } from './random';
import { listReports, type ReportFilter } from './reports/report-list';
import { resolveReport } from './reports/report-resolve';
import { createFakeCloudflare } from './analytics/fake-cloudflare';
import { createFakePostHog } from './analytics/fake-posthog';
import { createFakeNbu } from './services/fake-nbu';
import type { ErrorReport } from './error-reporter';
import type { ServedRequest } from './request-timings';
import { createVault } from './services/vault';
import { DEFAULT_STUDIO_HOST } from './config';
import { createFakeStudioPorts } from './studio/studio-fakes';
import { hashStudioPassword } from './studio/studio-password';

/** The Postgres of the repo's `compose.yaml`, which the tests use unless `DATABASE_URL` names another. */
const LOCAL_DATABASE_URL = 'postgres://slovo:slovo@localhost:55432/slovo';

/** A logger that writes nothing, for tests that don't read the logs. */
/** Who writes the switches in a test, for the Action log. */
const TEST_WRITE = { who: { kind: 'command', command: 'test' }, reason: 'test' } as const;

/** What `pnpm admin` runs its commands with, over the test's database. */
export function adminCommandDeps(admin: AdminAccess, database: Database): CommandDeps {
  return {
    admin,
    ownerChecks: createOwnerChecks({
      store: createOwnerCheckStore(database),
      clock: systemClock,
      admin,
    }),
    readFile: (path) => readFile(path, 'utf8'),
  };
}

export const silentLogger = pino({ enabled: false });

/** A logger that keeps the message of each line it writes, oldest first. */
export function keptMessages() {
  const messages: string[] = [];
  const logger = pino(
    {},
    {
      write: (line: string) => {
        messages.push((JSON.parse(line) as { msg: string }).msg);
      },
    },
  );
  return { messages, logger };
}

interface TestDatabase {
  /** The name of the new database. */
  readonly name: string;
  /** The URL of the new database. */
  readonly url: string;
  drop(): Promise<void>;
}

/**
 * Makes a database with a random name on the server `serverUrl` names and
 * runs the migrations on it unless told not to, so a test file never meets another's data.
 * Given a template, the database is a copy of that one, migrations and rows alike.
 */
export async function createTestDatabase(
  serverUrl: string,
  options: { readonly migrate?: boolean } | { readonly template: string } = {},
): Promise<TestDatabase> {
  const name = `slovo_test_${randomUUID().replaceAll('-', '')}`;
  const template = 'template' in options ? options.template : undefined;
  await onServer(
    serverUrl,
    template === undefined
      ? `CREATE DATABASE ${name}`
      : `CREATE DATABASE ${name} TEMPLATE ${template}`,
  );
  const drop = () => onServer(serverUrl, `DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  const url = new URL(serverUrl);
  url.pathname = `/${name}`;
  try {
    if (!('template' in options) && options.migrate !== false) {
      await migrateDatabase(url.href, silentLogger);
    }
  } catch (error) {
    await drop();
    throw error;
  }
  return { name, url: url.href, drop };
}

/**
 * Hands out databases of a test's own with the UA Edition's seed snapshot
 * imported. The snapshot is read, checked and imported once per test file,
 * into a template, and each database is a copy of it: a test pays a copy, not
 * an import of the whole Edition. The template is dropped after the file.
 */
export function importedDatabases(
  prepare: (database: Database) => Promise<unknown> = () => Promise.resolve(),
) {
  let template: Promise<TestDatabase> | undefined;
  afterAll(async () => {
    await template?.then(
      (made) => made.drop(),
      () => undefined,
    );
  });
  async function makeTemplate() {
    const made = await createTestDatabase(testDatabaseUrl());
    const database = createDatabase(made.url, silentLogger);
    try {
      const result = await testApp({ database }).importSnapshot(
        'uk',
        ukrainianFolder.dir,
        ukrainianSnapshot(),
      );
      if (!result.ok) throw new Error('the uk Edition did not import');
      await prepare(database);
    } finally {
      // A template takes no copy while a connection to it is open.
      await database.close();
    }
    return made;
  }
  return async (): Promise<TestDatabase> => {
    template ??= makeTemplate();
    const { name } = await template;
    return createTestDatabase(testDatabaseUrl(), { template: name });
  };
}

async function onServer(serverUrl: string, statement: string): Promise<void> {
  const client = new pg.Client({ connectionString: serverUrl, connectionTimeoutMillis: 5000 });
  try {
    await client.connect();
  } catch (cause) {
    throw new Error(
      `Postgres is not reachable at ${new URL(serverUrl).host}. ` +
        'Start Docker Desktop, then run `docker compose up --detach --wait` from the repo root.',
      { cause },
    );
  }
  try {
    await client.query(statement);
  } finally {
    await client.end();
  }
}

// The database of this test file, which its tests share and no other file sees.
let fileDatabase: TestDatabase | undefined;
beforeAll(async () => {
  fileDatabase = await createTestDatabase(process.env['DATABASE_URL'] ?? LOCAL_DATABASE_URL);
});
afterAll(() => fileDatabase?.drop());

const MIGRATIONS_DIR = fileURLToPath(new URL('../migrations', import.meta.url));
const JOURNAL_FILE = 'meta/_journal.json';
const JOURNAL = z.looseObject({ entries: z.array(z.looseObject({ tag: z.string() })) });

/**
 * The migrations folder as it was before the migration whose name ends with
 * `suffix`: a copy with the journal cut there, removed when the test finishes.
 */
export function migrationsBefore(suffix: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'slovo-migrations-'));
  onTestFinished(() => {
    rmSync(dir, { recursive: true, force: true });
  });
  cpSync(MIGRATIONS_DIR, dir, { recursive: true });
  const journal = JOURNAL.parse(JSON.parse(readFileSync(join(dir, JOURNAL_FILE), 'utf8')));
  const cut = journal.entries.findIndex((entry) => entry.tag.endsWith(suffix));
  if (cut === -1) throw new Error(`no migration ends with ${suffix}`);
  writeFileSync(
    join(dir, JOURNAL_FILE),
    JSON.stringify({ ...journal, entries: journal.entries.slice(0, cut) }),
  );
  return dir;
}

/** The URL of this test file's database, migrated. */
export function testDatabaseUrl(): string {
  if (fileDatabase === undefined) throw new Error('the test file has no database yet');
  return fileDatabase.url;
}

/**
 * The database at `url` behind a proxy that counts the bytes the database
 * sends: what a backend on `proxied.url` reads, as the database's network
 * transfer bills it. `read(run)` gives the bytes read while `run` ran.
 */
export async function countingProxy(url: string) {
  const target = new URL(url);
  let bytes = 0;
  const server = createServer((client) => {
    const upstream = connect(Number(target.port), target.hostname);
    upstream.on('data', (chunk: Buffer) => {
      bytes += chunk.length;
    });
    client.pipe(upstream);
    upstream.pipe(client);
    client.on('error', () => upstream.destroy());
    upstream.on('error', () => client.destroy());
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('the proxy has no port');
  const proxied = new URL(url);
  proxied.hostname = '127.0.0.1';
  proxied.port = String(address.port);
  return {
    url: proxied.toString(),
    read: async (run: () => Promise<unknown>): Promise<number> => {
      const before = bytes;
      await run();
      return bytes - before;
    },
    /** Takes no new connections; those open end with the pool that holds them. */
    close: () => {
      server.close();
    },
  };
}

// Timers stay real: only the time a test reads stands still.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

/** Moves the test's clock on, for better-auth and the backend alike. */
export function passTime(ms: number): void {
  vi.setSystemTime(Date.now() + ms);
}

/** A Mailer that keeps every email it is given, so a test reads the Sign-in code. */
interface FakeMailer extends Mailer {
  /** Every email sent, oldest first. */
  readonly sent: readonly Mail[];
  /** The code of the newest email to the address: six digits, or the ten letters that set up an admin TOTP. Throws when none was sent. */
  codeSentTo(email: string): string;
  /** Makes the next email fail to send, as ZeptoMail refusing it. */
  failNext(): void;
}

function createFakeMailer(): FakeMailer {
  const sent: Mail[] = [];
  let failing = false;
  return {
    sent,
    failNext() {
      failing = true;
    },
    send: (mail) => {
      if (failing) {
        failing = false;
        return Promise.reject(new Error('the email was not sent (ZeptoMail 500)'));
      }
      sent.push(mail);
      return Promise.resolve();
    },
    codeSentTo(email) {
      const code = sent
        .findLast((mail) => mail.to === email)
        ?.text.match(/\b(?:[0-9]{6}|[2-9a-z]{10})\b/)?.[0];
      if (code === undefined) throw new Error(`no Sign-in code was sent to ${email}`);
      return code;
    },
  };
}

/** Alerts that keep every alert they are given, oldest first. */
interface FakeAlerts extends Alerts {
  readonly sent: readonly Alert[];
}

function createFakeAlerts(): FakeAlerts {
  const sent: Alert[] = [];
  return {
    sent,
    send: (alert) => {
      sent.push(alert);
      return Promise.resolve();
    },
  };
}

/** The Google client id of the test backends, unless a test gives its own. */
export const TEST_GOOGLE_CLIENT_ID = 'slovo-test.apps.googleusercontent.com';

/** What a fake Google identity token carries, as the fake Google signed it. */
interface FakeGoogleToken extends GoogleIdentity {
  /** The client id of the app the token is for. */
  readonly audience: string;
  /** When the token runs out, in milliseconds since the epoch. */
  readonly expiresAt: number;
  /** The fake Google's signature; a token of another signer doesn't check. */
  readonly signature: string;
}

/** What makes a token the fake Google gives differ from the one a valid sign-in needs. */
interface FakeTokenOptions {
  /** The app the token is for; the backend's own client id unless given. */
  readonly audience?: string;
  /** When the token runs out; an hour from now unless given. */
  readonly expiresAt?: Date;
  /** Whether the fake Google signed it; a token signed by someone else doesn't check. */
  readonly signed?: boolean;
}

/** How long a Google identity token lasts. */
const GOOGLE_TOKEN_MS = 60 * 60 * 1000;

const FAKE_GOOGLE_SIGNATURE = 'signed-by-the-fake-google';

/**
 * A fake Google, in two parts: the sign-in sheet's side, which gives the app
 * identity tokens, and the verifier's side, which checks them the way the
 * real verifier checks Google's: the signature, the expiry against the
 * test's clock and the audience against the backend's client ids.
 */
export interface FakeGoogle extends GoogleVerifier {
  /**
   * An identity token for the email, as the sign-in sheet would give it:
   * for the backend's own app, for an hour, with the email verified and
   * hosted by Google, unless the test says otherwise.
   */
  token(
    identity: Partial<GoogleIdentity> & Pick<GoogleIdentity, 'email'>,
    options?: FakeTokenOptions,
  ): string;
}

export function createFakeGoogle(clientIds: readonly string[]): FakeGoogle {
  return {
    token(
      { email, subject = `google-${email}`, emailVerified = true, emailHosted = true },
      options = {},
    ) {
      const token: FakeGoogleToken = {
        subject,
        email,
        emailVerified,
        emailHosted,
        audience: options.audience ?? TEST_GOOGLE_CLIENT_ID,
        expiresAt: (options.expiresAt ?? new Date(Date.now() + GOOGLE_TOKEN_MS)).getTime(),
        signature: options.signed === false ? 'signed-by-someone-else' : FAKE_GOOGLE_SIGNATURE,
      };
      return Buffer.from(JSON.stringify(token)).toString('base64url');
    },
    verify(idToken) {
      if (clientIds.length === 0) return Promise.resolve({ ok: false, reason: 'not-configured' });
      let token: FakeGoogleToken;
      try {
        token = JSON.parse(Buffer.from(idToken, 'base64url').toString()) as FakeGoogleToken;
      } catch {
        return Promise.resolve({ ok: false, reason: 'invalid-token' });
      }
      if (token.signature !== FAKE_GOOGLE_SIGNATURE || token.expiresAt <= Date.now()) {
        return Promise.resolve({ ok: false, reason: 'invalid-token' });
      }
      if (!clientIds.includes(token.audience)) {
        return Promise.resolve({ ok: false, reason: 'foreign-audience' });
      }
      const { subject, email, emailVerified, emailHosted } = token;
      const identity = { subject, email, emailVerified, emailHosted };
      return Promise.resolve({ ok: true, identity });
    },
  };
}

/**
 * The app's bundle id (`app/app.json`), the audience of the fake Apple's
 * tokens unless a test names another: the backend checks an Apple token
 * against the AppConfig's bundle id (ADR 0047).
 */
export const UK_BUNDLE_ID = 'app.slovo.uk';

/** Who issues Apple identity tokens; the fake's tokens name it unless a test names another. */
export const APPLE_ISSUER = 'https://appleid.apple.com';

/** What a fake Apple identity token carries, as the fake Apple signed it. */
interface FakeAppleToken extends AppleIdentity {
  readonly issuer: string;
  /** The bundle id of the app the token is for. */
  readonly audience: string;
  /** When the token runs out, in milliseconds since the epoch. */
  readonly expiresAt: number;
  /** The fake Apple's signature; a token of another signer doesn't check. */
  readonly signature: string;
}

/** What makes a token the fake Apple gives differ from the one a valid sign-in needs. */
interface FakeAppleTokenOptions extends FakeTokenOptions {
  /** Who issued it; Apple unless given. */
  readonly issuer?: string;
}

/** How long an Apple identity token lasts. */
const APPLE_TOKEN_MS = 10 * 60 * 1000;

const FAKE_APPLE_SIGNATURE = 'signed-by-the-fake-apple';

/**
 * A fake Apple, in two parts: the sign-in sheet's side, which gives the app
 * identity tokens, and the verifier's side, which checks them the way the
 * real verifier checks Apple's: the signature, the issuer, the expiry against
 * the test's clock and the audience against the app's bundle id.
 */
export interface FakeApple extends AppleVerifier {
  /**
   * An identity token for the email, as the sign-in sheet would give it: from
   * Apple, for the UA Edition's app, for ten minutes, unless the test
   * says otherwise.
   */
  token(
    identity: Partial<AppleIdentity> & Pick<AppleIdentity, 'email'>,
    options?: FakeAppleTokenOptions,
  ): string;
}

export function createFakeApple(): FakeApple {
  return {
    token({ email, subject = `apple-${email}`, emailHosted = true }, options = {}) {
      const token: FakeAppleToken = {
        subject,
        email,
        emailHosted,
        issuer: options.issuer ?? APPLE_ISSUER,
        audience: options.audience ?? UK_BUNDLE_ID,
        expiresAt: (options.expiresAt ?? new Date(Date.now() + APPLE_TOKEN_MS)).getTime(),
        signature: options.signed === false ? 'signed-by-someone-else' : FAKE_APPLE_SIGNATURE,
      };
      return Buffer.from(JSON.stringify(token)).toString('base64url');
    },
    verify(idToken, bundleId) {
      let token: FakeAppleToken;
      try {
        token = JSON.parse(Buffer.from(idToken, 'base64url').toString()) as FakeAppleToken;
      } catch {
        return Promise.resolve({ ok: false, reason: 'invalid-token' });
      }
      if (
        token.signature !== FAKE_APPLE_SIGNATURE ||
        token.issuer !== APPLE_ISSUER ||
        token.expiresAt <= Date.now()
      ) {
        return Promise.resolve({ ok: false, reason: 'invalid-token' });
      }
      if (token.audience !== bundleId) {
        return Promise.resolve({ ok: false, reason: 'foreign-audience' });
      }
      const { subject, email, emailHosted } = token;
      return Promise.resolve({ ok: true, identity: { subject, email, emailHosted } });
    },
  };
}

/** A fake Apple revoker: it keeps each code it revokes and answers what the test said, success unless told. */
export interface FakeAppleRevoker extends AppleRevoker {
  readonly revoked: readonly { readonly code: string; readonly bundleId: string }[];
  /** Every later revocation fails with the message. */
  fails(message: string): void;
  /** Every later revocation finds no Sign in with Apple key. */
  notConfigured(): void;
}

export function createFakeAppleRevoker(): FakeAppleRevoker {
  const revoked: { code: string; bundleId: string }[] = [];
  let answer: AppleRevocation = { ok: true };
  return {
    revoked,
    fails(message) {
      const error = new Error(message);
      error.name = 'AppleRevocationError';
      answer = { ok: false, reason: 'failed', error };
    },
    notConfigured() {
      answer = { ok: false, reason: 'not-configured' };
    },
    revoke(code, bundleId) {
      revoked.push({ code, bundleId });
      return Promise.resolve(answer);
    },
  };
}

/**
 * An editions folder made for one test, with an Edition for each id: a copy of
 * the UA Edition's config and strings under its own id. `change` changes each
 * config. An Edition gets the fonts its check reads when a test first asks for
 * its content, the seed snapshot under its id.
 */
export function testEditions(
  ids: readonly string[],
  change: (config: EditionConfig) => EditionConfig = (config) => config,
) {
  const dir = mkdtempSync(join(tmpdir(), 'slovo-editions-'));
  onTestFinished(() => {
    rmSync(dir, { recursive: true, force: true });
  });
  const config = JSON.parse(readFileSync(ukrainianFolder.path('config'), 'utf8')) as EditionConfig;
  for (const id of ids) {
    const edition = editionFiles(join(dir, id));
    cpSync(ukrainianFolder.path('strings'), edition.path('strings'));
    cpSync(ukrainianFolder.path('tokens'), edition.path('tokens'));
    writeFileSync(edition.path('config'), JSON.stringify(change({ ...config, id })));
  }

  return {
    /** Every Edition of the folder, as the backend reads them now. */
    read(): Edition[] {
      return readEditions(dir);
    },
    /** The Edition's folder and the seed snapshot under its id, as an import reads them. */
    content(id: string): { readonly editionDir: string; readonly snapshot: ContentSnapshot } {
      const { dir: editionDir } = editionFiles(join(dir, id));
      // The Edition check reads the font of the Word of the Day the config names.
      // and the Word Fonts, Feed Backgrounds and Feed Music its tokens name.
      for (const files of [FONTS_DIR, WORD_FONTS_DIR, FEED_BACKGROUNDS_DIR, FEED_MUSIC_DIR]) {
        cpSync(join(ukrainianFolder.dir, files), join(editionDir, files), { recursive: true });
      }
      return { editionDir, snapshot: { ...ukrainianSnapshot(), editionId: id } };
    },
  };
}

/** The secret the test backends sign their Sessions with. */
export const TEST_AUTH_SECRET = 'a-test-secret-that-is-at-least-32-characters';

/** An IP address no other test uses, from the range kept for documentation (RFC 3849). */
export const newIp = () =>
  `2001:db8:${[0, 0].map(() => randomInt(0x10000).toString(16)).join(':')}::1`;

/**
 * What Node's HTTP server gives the app with a request that came on a
 * connection from the IP address: the part the app reads.
 */
const connectionFrom = (ip: string) =>
  ({ incoming: { socket: { remoteAddress: ip } } }) as unknown as HttpBindings;

/** The AppConfig of the repo (ADR 0065), the one app the backend serves. */
export const testAppConfig = openAppConfig(REPO_DIR).config;

/** The fake GitHub's open pull request, CI runs, milestones and release. */
export const GITHUB_FIXTURE: {
  pullRequests: PullRequest[];
  recentCi: RecentCiRun[];
  milestones: Milestone[];
  releases: Release[];
} = {
  pullRequests: [
    {
      number: 1750,
      title: 'feat(admin): the Розробка section',
      author: 'anton',
      url: 'https://github.com/ToxaNn1/slovo/pull/1750',
      draft: false,
      updatedAt: '2026-11-08T09:00:00.000Z',
    },
  ],
  recentCi: [
    {
      state: 'success',
      url: 'https://github.com/ToxaNn1/slovo/actions/runs/2',
      finishedAt: '2026-11-08T08:00:00.000Z',
    },
    {
      state: 'failure',
      url: 'https://github.com/ToxaNn1/slovo/actions/runs/1',
      finishedAt: '2026-11-08T07:00:00.000Z',
    },
  ],
  milestones: [
    { title: '1.0 Release', open: 30, closed: 0, dueOn: null },
    { title: 'Backlog', open: 9, closed: 1, dueOn: null },
    { title: '0.10 Later', open: 2, closed: 0, dueOn: null },
    { title: '0.9 Beta', open: 4, closed: 12, dueOn: '2026-12-01T00:00:00.000Z' },
    { title: '0.1', open: 0, closed: 16, dueOn: null },
    { title: '0.1x', open: 1, closed: 0, dueOn: null },
  ],
  releases: [
    {
      tag: 'v0.8.0',
      name: '0.8',
      publishedAt: '2026-10-20T10:00:00.000Z',
      url: 'https://github.com/ToxaNn1/slovo/releases/tag/v0.8.0',
    },
  ],
};

/** The fake EAS's one build. */
export const EAS_FIXTURE: EasBuild[] = [
  {
    id: 'build-1',
    platform: 'ios',
    profile: 'production',
    status: 'finished',
    appVersion: '0.8.0',
    buildNumber: '42',
    createdAt: '2026-11-07T18:00:00.000Z',
    url: 'https://expo.dev/accounts/slovo/projects/slovo/builds/build-1',
  },
];

/** A fake outside service: it counts its calls and fails once told to. */
interface FakeSource {
  /** How many reads it answered. */
  readonly calls: number;
  /** From now on every read answers `unavailable`. */
  fail(): void;
}

const unavailable = { ok: false, reason: 'unavailable' } as const;

/** A GitHub that answers GITHUB_FIXTURE. */
export function createFakeGitHub(): GitHubSource & FakeSource {
  let calls = 0;
  let failing = false;
  const answer =
    <Value>(value: Value) =>
    () => {
      calls += 1;
      return Promise.resolve(failing ? unavailable : ({ ok: true, value } as const));
    };
  return {
    get calls() {
      return calls;
    },
    fail: () => (failing = true),
    pullRequests: answer(GITHUB_FIXTURE.pullRequests),
    recentCi: answer(GITHUB_FIXTURE.recentCi),
    milestones: answer(GITHUB_FIXTURE.milestones),
    releases: answer(GITHUB_FIXTURE.releases),
  };
}

/** An EAS that answers EAS_FIXTURE. */
export function createFakeEas(): EasSource & FakeSource {
  let calls = 0;
  let failing = false;
  return {
    get calls() {
      return calls;
    },
    fail: () => (failing = true),
    latestBuilds: (limit) => {
      calls += 1;
      return Promise.resolve(
        failing ? unavailable : { ok: true, value: EAS_FIXTURE.slice(0, limit) },
      );
    },
  };
}

interface TestAppOptions {
  /** Every procedure described at /docs/openapi.json unless given. */
  readonly apiDocs?: ApiDocs;
  /** A database of the test's own, which the test closes; the file's database unless given. */
  readonly database?: Database;
  /** A silent logger unless given. */
  readonly logger?: Logger;
  /** The repo's AppConfig unless given. */
  readonly app?: AppConfig;
  /** The Editions the backend serves; the repo's own unless given. */
  readonly editions?: readonly Edition[];
  /** The backend's Google client ids; the test one unless given. None turns Google sign-in off. */
  readonly googleClientIds?: readonly string[];
  /** The Google verifier; the fake Google of the client ids unless given. */
  readonly google?: GoogleVerifier;
  /** The Apple verifier; the fake Apple unless given. */
  readonly apple?: AppleVerifier;
  /** Where the ids of new Collection Links come from; the system's randomness unless given. */
  readonly random?: Random;
  /** How many proxies in front of the backend it trusts; none unless given. */
  readonly trustedProxyHops?: number;
  /** The secret header value the app's Cloudflare zone sets; none unless given. */
  readonly edgeSecret?: string | undefined;
  /** The Android app's signing certificate fingerprints; none unless given. */
  readonly androidCertFingerprints?: readonly string[];
  /** The built owner admin app's folder; none unless given. */
  readonly adminDist?: string;
  /** GitHub, for Розробка; a fake GitHub unless given. */
  readonly github?: GitHubSource;
  /** EAS, for Розробка; a fake EAS unless given. */
  readonly eas?: EasSource;
  /** Cloudflare Web Analytics of the landing site; a fake Cloudflare unless `unset`, as with no token. */
  readonly cloudflare?: 'unset';
  /** The usage ports of «Сервіси», by Service name; none unless given. */
  readonly usage?: Readonly<Record<string, UsagePort>>;
  /** Sees every answer before the test gets it, with the request it answers. */
  readonly onAnswer?: (request: Request, response: Response) => Promise<void>;
  /** The Vault of the Service entries; on under a fake key made for the test unless given. */
  readonly vault?: ServiceVault;
  /** Студія Рупора on its host with fake ports, as when its variables are set; off unless given. */
  readonly studio?: { readonly dist?: string; readonly passwordHash?: string };
}

/**
 * The backend built by its composition root, with the test's clock, a fake
 * Mailer, a fake Google and a fake Apple, and the ways a test sends it requests: the API's client, or a
 * request of its own. Every request goes to the app in process, so no port is
 * opened, and comes on a connection: from the backend's own IP address unless
 * the test names another, so the limits per IP of one test never reach
 * another. The database it opens closes when the test finishes.
 */
export function testApp({
  database: given,
  logger = silentLogger,
  app: appConfig = testAppConfig,
  editions = readEditions(EDITIONS_DIR),
  googleClientIds = [TEST_GOOGLE_CLIENT_ID],
  google: givenGoogle,
  apple: givenApple,
  random = systemRandom,
  trustedProxyHops = 0,
  edgeSecret,
  androidCertFingerprints = [],
  adminDist,
  github = createFakeGitHub(),
  eas = createFakeEas(),
  cloudflare: cloudflareOption,
  usage = {},
  onAnswer,
  vault = createVault(randomBytes(32)),
  studio: studioOption,
  apiDocs = 'full',
}: TestAppOptions = {}) {
  const studioPorts = createFakeStudioPorts();
  const database = given ?? createDatabase(testDatabaseUrl(), silentLogger);
  const mediaStore = memoryMediaStore();
  const mailer = createFakeMailer();
  const alerts = createFakeAlerts();
  const posthog = createFakePostHog();
  const nbu = createFakeNbu();
  const cloudflare = createFakeCloudflare();
  const google = createFakeGoogle(googleClientIds);
  const apple = createFakeApple();
  const appleRevoker = createFakeAppleRevoker();
  const reports: ErrorReport[] = [];
  const served: ServedRequest[] = [];
  const sentry = createFakeSentry();
  const app = createApp({
    apiDocs,
    database,
    clock: systemClock,
    random,
    logger,
    app: appConfig,
    editions,
    mailer,
    alerts,
    posthog,
    webAnalytics: cloudflareOption === 'unset' ? undefined : cloudflare,
    nbu,
    google: givenGoogle ?? google,
    apple: givenApple ?? apple,
    appleRevoker,
    authSecret: TEST_AUTH_SECRET,
    // A fake Sentry: it keeps every report.
    reporter: { report: (report) => reports.push(report) },
    // A fake Sentry's timings: it keeps every served request.
    timings: { served: (request) => served.push(request) },
    trustedProxyHops,
    edgeSecret,
    androidCertFingerprints,
    adminDist,
    github,
    eas,
    sentry,
    usage,
    ciToken: TEST_CI_TOKEN,
    mediaBase: TEST_MEDIA_BASE,
    mediaStore,
    vault,
    studio: studioOption && {
      host: DEFAULT_STUDIO_HOST,
      dist: studioOption.dist,
      passwordHash: studioOption.passwordHash ?? TEST_STUDIO_PASSWORD_HASH,
      renderSecret: TEST_STUDIO_RENDER_SECRET,
      ports: studioPorts,
      freestyleRuntime: 'test-runtime',
    },
  });
  const ip = newIp();
  // The one way a request reaches the app.
  const send = async (request: Request, from = ip) => {
    const response = await app.fetch(request, connectionFrom(from));
    await onAnswer?.(request, response);
    return response;
  };
  // The client the app uses, built from the contract, with its fetch pointed
  // at the app in process.
  const clientWith = (headers: Record<string, string>, from = ip) =>
    createApiClient({
      url: 'http://backend.test',
      fetch: (request) => send(request, from),
      headers,
    });
  // A test may close the database before the end, which closes it once.
  let closed: Promise<void> | undefined;
  const close = () => (closed ??= database.close());
  if (given === undefined) onTestFinished(close);
  /**
   * What the database keeps of the email's Account, how many Accounts it
   * keeps for the email, and the Sign-in code waiting for it.
   */
  async function rowsOf(email: string) {
    const { db } = database;
    const found = await db.select().from(accounts).where(eq(accounts.email, email));
    const [account] = found;
    const ofAccount = async (table: typeof sessions | typeof signInMethods) =>
      account === undefined ? [] : db.select().from(table).where(eq(table.accountId, account.id));
    return {
      account,
      accountRows: found.length,
      sessions: await ofAccount(sessions),
      signInMethods: await ofAccount(signInMethods),
      signInCode: await keptSignInCode(database, email),
    };
  }
  return {
    /** The app itself, for a test that serves it over HTTP. */
    app,
    /** The fake Media Store the content editor keeps Illustrations in. */
    mediaStore,
    /** The IP address the requests come from unless the test names another. */
    ip,
    /** Every email the backend sent. */
    mailer,
    /** Every alert the backend sent the owner. */
    alerts,
    /** The fake Sentry Якість reads. */
    sentry,
    /** The fake PostHog the Аналітика reads from. */
    posthog,
    /** The fake Cloudflare the Аналітика's «Лендинг» reads from. */
    cloudflare,
    /** The fake NBU «Сервіси» reads the dollar's rate from. */
    nbu,
    /** The fake Google the backend verifies tokens with, and the tokens its sign-in sheet gives. */
    google,
    /** The fake Apple the backend verifies tokens with, and the tokens its sign-in sheet gives. */
    apple,
    /** The fake Apple revoker the backend revokes SLOVO at Apple with when an Apple Account is deleted. */
    appleRevoker,
    /** Every report of an unexpected failure the backend sent, oldest first. */
    reports: reports as readonly ErrorReport[],
    /** Every served request the backend timed, oldest first. */
    served: served as readonly ServedRequest[],
    database,
    /** What the database keeps of the Sign-in code waiting for the email (see the Authenticator). */
    keptSignInCode: (email: string) => keptSignInCode(database, email),
    rowsOf,
    /** The studio's fake model, Telegram, R2 and studio-render. */
    studioPorts,
    /** Sends a request of the test's own, to read what the client doesn't, such as headers. */
    request: (path: string, init?: RequestInit, from?: string) =>
      send(new Request(new URL(path, 'http://backend.test'), init), from),
    /** Sends a whole request of the test's own, to another host too, such as the studio's. */
    send,
    client: clientWith({}),
    /** The client of a request with the headers, such as the admin's cookie and write header. */
    clientWith,
    /** The client of a device signed in with the Session's token. */
    clientOf: (token: string) => clientWith({ authorization: `Bearer ${token}` }),
    /** The client of a device whose requests come from the IP address. */
    clientFrom: (from: string) => clientWith({}, from),
    /** The Kill switch of the feature in the Edition, as the switches command turns it off. */
    kill: (editionId: string, feature: string) =>
      createEditions({ database, clock: systemClock, editions, alerts }).kill(
        feature,
        editionId,
        TEST_WRITE,
      ),
    /** Clears every Rule of the feature in the Edition, back to the Edition's state. */
    clearRules: (editionId: string, feature: string) =>
      createEditions({ database, clock: systemClock, editions, alerts }).setRules(
        editionId,
        feature,
        [],
        TEST_WRITE,
      ),
    /** The Edition's media rows, written as the Recording generation and the Illustration upload write them. */
    media: createMediaRows({ database, clock: systemClock }),
    /** Imports a content snapshot into the content tables, as `import --snapshot` does. */
    importSnapshot: (
      editionId: string,
      editionDir: string,
      snapshot: ContentSnapshot,
      options?: { override?: boolean },
    ) =>
      createContentStore({
        database,
        clock: systemClock,
        editions: createEditions({ database, clock: systemClock, editions, alerts }),
      }).importSnapshot(editionId, editionDir, snapshot, options),
    /** The lines the reports list command prints of the reports the backend keeps. */
    listReports: (filter?: ReportFilter) => listReports(database, filter),
    /** What the reports resolve command prints and exits with for the id. */
    resolveReport: (id: string) => resolveReport(database, id),
    /** What the collection-links delete command prints and exits with for the id. */
    deleteCollectionLink: (id: string) => deleteCollectionLink(database, id),
    /** Closes the database the backend opened, as when Postgres goes away. */
    close,
  };
}

/** The secret `studio-render` reports with in tests. */
export const TEST_STUDIO_RENDER_SECRET = 'a test studio-render secret of 32+ characters';

/** The studio's shared password in tests, and its hash, made once per test file. */
export const TEST_STUDIO_PASSWORD = 'a test studio password';
export const TEST_STUDIO_PASSWORD_HASH = hashStudioPassword(TEST_STUDIO_PASSWORD);

/** The token CI pushes its history with, in tests. */
/** The Media Store's URL root the test backend names. */
export const TEST_MEDIA_BASE = 'https://media.slovo.test';

export const TEST_CI_TOKEN = 'a-test-ci-history-token-of-32-characters-at-least';

/** A Sentry that answers the numbers a test sets, and counts the reads it was asked. */
export interface FakeSentry extends SentryReader {
  /** The number every later read of the kind answers, for a window ending at or before `until` (now unless given). */
  set(
    read: SentryRead | SentryAlertRead,
    value: number | null | { readonly atLeast: number },
    window?: 'now' | 'yesterday',
  ): void;
  /** Every later read answers rate-limited until the time, or answers again when `undefined`. */
  limit(retryAt: Date | undefined): void;
  /** The windows of the reads asked, oldest first. */
  readonly asked: readonly ({ readonly read: SentryRead | SentryAlertRead } & SentryWindow)[];
}

/**
 * A fake Sentry. A read whose window ends a day or more before the newest
 * window asked of its kind answers its `yesterday` number, any other its
 * `now` number; numbers not set answer `null`.
 */
export function createFakeSentry(): FakeSentry {
  const numbers = new Map<string, number | null | { readonly atLeast: number }>();
  const asked: ({ read: SentryRead | SentryAlertRead } & SentryWindow)[] = [];
  let limitedUntil: Date | undefined;
  return {
    asked,
    set: (read, value, window = 'now') => numbers.set(`${read}|${window}`, value),
    limit: (retryAt) => (limitedUntil = retryAt),
    read(read, window) {
      asked.push({ read, ...window });
      if (limitedUntil !== undefined) {
        return Promise.resolve({ ok: false, reason: 'rate-limited', retryAt: limitedUntil });
      }
      const behind = Date.now() - window.to.getTime() >= 24 * 60 * 60 * 1000;
      const value = numbers.get(`${read}|${behind ? 'yesterday' : 'now'}`) ?? null;
      return Promise.resolve(
        value !== null && typeof value === 'object' ? { ok: true, ...value } : { ok: true, value },
      );
    },
  };
}

/** The headers of the admin app: its write header, and the session cookie when signed in. */
export const adminHeaders = (cookie?: string): Record<string, string> => ({
  [ADMIN_WRITE_HEADER]: '1',
  ...(cookie === undefined ? {} : { cookie }),
});

/**
 * Makes the ids Words of the Edition in its content tables, live or retired,
 * each with its id for its Lemma and no other field: what a Community
 * Counter takes (ADR 0090). An id already there is left as it is.
 */
export async function contentWordsOf(
  { db }: Database,
  editionId: string,
  ids: readonly string[],
  { retired = false }: { readonly retired?: boolean } = {},
): Promise<void> {
  if (ids.length === 0) return;
  const batchId = await newBatch(db, { editionId, changedBy: 'agent:test', createdAt: new Date() });
  await db
    .insert(contentWords)
    .values(
      ids.map((id) => ({
        editionId,
        id,
        fields: sql`jsonb_build_object('lemma', ${id}::text)`,
        recordVersion: 1,
        contentVersion: 1,
        retired,
        changedBy: 'agent:test' as const,
        changedAt: new Date(),
        batchId,
        needsNewRecording: false,
      })),
    )
    .onConflictDoNothing();
}

/** The `name=value` of the admin session cookie an answer sets. */
export function adminCookieOf(response: Response): string {
  const set = response.headers.get('set-cookie') ?? '';
  const pair = set.split(';')[0] ?? '';
  if (!pair.startsWith(`${ADMIN_SESSION_COOKIE}=`)) throw new Error('no admin session cookie set');
  return pair;
}

/**
 * Signs the Admin user in as the admin app does, the first time: the emailed
 * code, the TOTP set-up, then the code and a TOTP. Answers the session and the
 * device cookie, the client of the session, and what the set-up showed.
 */
export async function signInAdmin(backend: ReturnType<typeof testApp>, email: string) {
  const anonymous = backend.clientWith(adminHeaders());
  await anonymous.admin.requestCode({ email });
  const code = backend.mailer.codeSentTo(email);
  const enrolment = await anonymous.admin.verifyCode({ email, code });
  if (enrolment.next !== 'enrol') throw new Error(`${email} has a TOTP already`);
  const response = await backend.request('/v1/admin/sign-in', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...adminHeaders() },
    body: JSON.stringify({
      email,
      code,
      factor: { kind: 'totp', totp: totpOf(hmacSha1, enrolment.secret, new Date()) },
    }),
  });
  if (response.status !== 200) throw new Error(`sign-in answered ${String(response.status)}`);
  const cookie = adminCookieOf(response);
  const device = response.headers
    .getSetCookie()
    .find((set) => set.startsWith('slovo_admin_device='))
    ?.split(';')[0];
  /** The next TOTP of the person: it passes to the next 30-second step, as each signs once. */
  const nextTotp = () => {
    passTime(30_000);
    return totpOf(hmacSha1, enrolment.secret, new Date());
  };
  const client = backend.clientWith(adminHeaders(cookie));
  return { email, cookie, device, enrolment, nextTotp, client };
}

/** Adds an Admin user of the role to the backend's database, and signs them in. */
export async function signedInAdmin(
  backend: ReturnType<typeof testApp>,
  role: AdminRole,
  email = `${role}-${randomUUID()}@example.com`,
) {
  await createAdminStore(backend.database).addAdminUser({ email, role, createdAt: new Date() });
  return signInAdmin(backend, email);
}

/** A square PNG header of the size, padded to the length in bytes; the seed makes its content its own. */
export function png(width: number, height: number, length = 2_000, seed = 0): Buffer {
  const bytes = Buffer.alloc(length, seed);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]).copy(bytes);
  bytes.write('IHDR', 12, 'latin1');
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
}

/**
 * The batch an Агент opened, made to publish its writes at once as an Admin
 * user's does: for the tests of the write checks and of what a publish does,
 * written with an Агент token.
 */
export async function publishedAtOnce(
  { db }: Database,
  opened: Promise<{ readonly batchId: string }>,
): Promise<{ batchId: string }> {
  const { batchId } = await opened;
  await db.update(contentBatches).set({ held: false }).where(eq(contentBatches.id, batchId));
  return { batchId };
}
