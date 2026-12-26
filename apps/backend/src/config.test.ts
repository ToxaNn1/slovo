import { describe, expect, it, vi } from 'vitest';

import {
  CronConfigSchema,
  MediaImportConfigSchema,
  MigrateConfigSchema,
  readConfig,
  RecordingsConfigSchema,
  ServerConfigSchema,
} from './config';

const BASE = {
  DATABASE_URL: 'postgres://user:pass@localhost:5432/slovo',
  AUTH_SECRET: 'a-test-secret-that-is-at-least-32-characters',
};
const R2 = {
  R2_ACCOUNT_ID: 'account',
  R2_BUCKET: 'bucket',
  R2_ACCESS_KEY_ID: 'access',
  R2_SECRET_ACCESS_KEY: 'secret',
};
const PRODUCTION = {
  ...BASE,
  ...R2,
  NODE_ENV: 'production',
  ZEPTOMAIL_TOKEN: 'token',
  MAIL_FROM: 'slovo@example.org',
  MEDIA_BASE: 'https://media.example.org',
  TRUSTED_PROXY_HOPS: '1',
};
const APPLE = { APPLE_TEAM_ID: 'TEAM123456', APPLE_KEY_ID: 'KEY1234567', APPLE_PRIVATE_KEY: 'p8' };
const VAULT_KEY = Buffer.alloc(32, 7).toString('base64');

/** The variables, each with its messages, a configuration refuses. */
function problems(
  schema: {
    safeParse(env: unknown): { error?: { issues: { path: PropertyKey[]; message: string }[] } };
  },
  env: Record<string, string>,
) {
  return (schema.safeParse(env).error?.issues ?? []).map(
    ({ path, message }) => `${path.map(String).join('.')}: ${message}`,
  );
}

describe('the server configuration', () => {
  it('reads Google client ids comma-separated, trimmed, the empty ones left out', () => {
    expect(ServerConfigSchema.parse(BASE).GOOGLE_CLIENT_IDS).toEqual([]);
    expect(
      ServerConfigSchema.parse({ ...BASE, GOOGLE_CLIENT_IDS: ' a.apps , ,b.apps,' })
        .GOOGLE_CLIENT_IDS,
    ).toEqual(['a.apps', 'b.apps']);
  });

  it('refuses the AUTH_SECRET of .env.example and a VAULT_KEY that is the AUTH_SECRET', () => {
    expect(
      problems(ServerConfigSchema, {
        ...BASE,
        AUTH_SECRET: 'replace-with-at-least-32-random-characters',
      }),
    ).toEqual(['AUTH_SECRET: is the example value; make your own: openssl rand -base64 32']);
    expect(problems(ServerConfigSchema, { ...BASE, AUTH_SECRET: VAULT_KEY, VAULT_KEY })).toEqual([
      'VAULT_KEY: must not be the AUTH_SECRET',
    ]);
    expect(ServerConfigSchema.parse({ ...BASE, VAULT_KEY }).VAULT_KEY).toEqual(Buffer.alloc(32, 7));
    expect(problems(ServerConfigSchema, { ...BASE, VAULT_KEY: 'short' })).toEqual([
      'VAULT_KEY: must be 32 bytes in base64: openssl rand -base64 32',
    ]);
  });

  it('refuses a MEDIA_BASE that ends with a slash, and serves development from localhost', () => {
    expect(
      problems(ServerConfigSchema, { ...BASE, MEDIA_BASE: 'https://media.example.org/' }),
    ).toEqual(['MEDIA_BASE: must not end with a slash']);
    expect(ServerConfigSchema.parse(BASE).mediaBase).toBe('http://localhost:8787/media');
    expect(
      ServerConfigSchema.parse({ ...BASE, MEDIA_BASE: 'https://media.example.org' }).mediaBase,
    ).toBe('https://media.example.org');
  });

  it('names each Apple key variable unset while another is set, and reads the key with all three', () => {
    for (const name of Object.keys(APPLE) as (keyof typeof APPLE)[]) {
      const { [name]: _unset, ...others } = APPLE;
      expect(problems(ServerConfigSchema, { ...BASE, ...others })).toEqual([
        `${name}: is required with the other Apple key variables`,
      ]);
      expect(problems(ServerConfigSchema, { ...BASE, [name]: APPLE[name] })).toHaveLength(2);
    }
    expect(ServerConfigSchema.parse({ ...BASE, ...APPLE }).appleKey).toEqual({
      teamId: 'TEAM123456',
      keyId: 'KEY1234567',
      privateKey: 'p8',
    });
  });

  it('names each R2 variable unset while another is set, or in production', () => {
    for (const name of Object.keys(R2) as (keyof typeof R2)[]) {
      const { [name]: _unset, ...others } = R2;
      expect(problems(ServerConfigSchema, { ...BASE, ...others })).toEqual([
        `${name}: is required with the other R2 variables`,
      ]);
      const { [name]: _gone, ...production } = PRODUCTION;
      expect(problems(ServerConfigSchema, production)).toEqual([
        `${name}: is required in production`,
      ]);
    }
    expect(ServerConfigSchema.parse(BASE).r2).toBeUndefined();
    expect(ServerConfigSchema.parse({ ...BASE, ...R2 }).r2).toEqual({
      accountId: 'account',
      bucket: 'bucket',
      accessKeyId: 'access',
      secretAccessKey: 'secret',
    });
  });

  it('refuses in production each of its mail and Media Store variables, and no trusted hop', () => {
    expect(ServerConfigSchema.safeParse(PRODUCTION).success).toBe(true);
    for (const name of ['ZEPTOMAIL_TOKEN', 'MAIL_FROM', 'MEDIA_BASE'] as const) {
      const { [name]: _unset, ...env } = PRODUCTION;
      expect(problems(ServerConfigSchema, env)).toEqual([`${name}: must be set in production`]);
    }
    expect(problems(ServerConfigSchema, { ...PRODUCTION, TRUSTED_PROXY_HOPS: '0' })).toEqual([
      'TRUSTED_PROXY_HOPS: must be 1 or more in production',
    ]);
    expect(problems(ServerConfigSchema, { ...PRODUCTION, TRUSTED_PROXY_HOPS: '2' })).toEqual([
      'EDGE_SECRET: must be set in production with TRUSTED_PROXY_HOPS=2',
    ]);
    expect(
      problems(ServerConfigSchema, {
        ...PRODUCTION,
        TRUSTED_PROXY_HOPS: '2',
        EDGE_SECRET: 'e'.repeat(32),
      }),
    ).toEqual([]);
    expect(problems(ServerConfigSchema, { ...BASE, EDGE_SECRET: 'e'.repeat(32) })).toEqual([
      'EDGE_SECRET: needs TRUSTED_PROXY_HOPS=2',
    ]);
    expect(
      problems(ServerConfigSchema, {
        ...BASE,
        TRUSTED_PROXY_HOPS: '2',
        EDGE_SECRET: 'e'.repeat(32),
      }),
    ).toEqual([]);
  });

  it('refuses on the Staging Deployment each variable that could send Analytics or write media', () => {
    const refused = {
      ...R2,
      POSTHOG_PERSONAL_API_KEY: 'k',
      POSTHOG_PROJECT_ID: '1',
      POSTHOG_HOST: 'https://eu.posthog.com',
    };
    expect(problems(ServerConfigSchema, { ...BASE, DEPLOYMENT: 'staging', ...refused })).toEqual(
      Object.keys(refused).map((name) => `${name}: must not be set on the Staging Deployment`),
    );
    const { R2_BUCKET: _unset, ...someR2 } = R2;
    expect(problems(ServerConfigSchema, { ...BASE, DEPLOYMENT: 'staging' })).toEqual([]);
    expect(problems(ServerConfigSchema, { ...BASE, DEPLOYMENT: '', ...someR2 })).toEqual([
      'R2_BUCKET: is required with the other R2 variables',
    ]);
  });

  it('reads PostHog, Railway and Web Analytics only with all their variables', () => {
    const posthog = { POSTHOG_PERSONAL_API_KEY: 'key', POSTHOG_PROJECT_ID: '12' };
    const railway = {
      RAILWAY_READ_TOKEN: 'token',
      RAILWAY_PROJECT_ID: 'project',
      RAILWAY_ENVIRONMENT_ID: 'env',
    };
    const cloudflare = { CLOUDFLARE_ANALYTICS_TOKEN: 'cf', CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32) };
    const full = ServerConfigSchema.parse({
      ...BASE,
      ...posthog,
      ...railway,
      ...cloudflare,
      NODE_ENV: 'development',
    });
    expect(full.posthog).toEqual({
      apiKey: 'key',
      projectId: '12',
      host: 'https://eu.posthog.com',
    });
    expect(
      ServerConfigSchema.parse({ ...BASE, ...posthog, POSTHOG_HOST: 'https://us.posthog.com' })
        .posthog?.host,
    ).toBe('https://us.posthog.com');
    expect(full.railway).toEqual({ token: 'token', projectId: 'project', environmentId: 'env' });
    expect(full.webAnalytics).toEqual({ token: 'cf', accountId: 'a'.repeat(32) });
    for (const [group, read] of [
      [posthog, 'posthog'],
      [railway, 'railway'],
      [cloudflare, 'webAnalytics'],
    ] as const) {
      for (const name of Object.keys(group)) {
        const env = Object.fromEntries(
          Object.entries({ ...BASE, ...group, NODE_ENV: 'development' }).filter(
            ([key]) => key !== name,
          ),
        );
        expect(ServerConfigSchema.parse(env)[read]).toBeUndefined();
      }
    }
  });

  it('sends the emails to ZeptoMail with a token, else to Mailpit', () => {
    expect(ServerConfigSchema.parse(BASE).mail).toEqual({
      kind: 'mailpit',
      url: 'http://localhost:8025',
      from: 'no-reply@slovo.app',
    });
    expect(
      ServerConfigSchema.parse({
        ...BASE,
        MAILPIT_URL: 'http://mailpit:8025',
        MAIL_FROM: 'a@b.org',
      }).mail,
    ).toEqual({ kind: 'mailpit', url: 'http://mailpit:8025', from: 'a@b.org' });
    expect(ServerConfigSchema.parse({ ...BASE, ZEPTOMAIL_TOKEN: 't' }).mail).toEqual({
      kind: 'zeptomail',
      apiUrl: 'https://api.zeptomail.eu/v1.1/email',
      token: 't',
      from: 'no-reply@slovo.app',
    });
    expect(
      ServerConfigSchema.parse({
        ...BASE,
        ZEPTOMAIL_TOKEN: 't',
        ZEPTOMAIL_API_URL: 'https://api.zeptomail.com/v1.1/email',
      }).mail,
    ).toMatchObject({ apiUrl: 'https://api.zeptomail.com/v1.1/email' });
  });
});

describe('the commands configurations', () => {
  it('reads the Cron service with its usage ports only when each is whole', () => {
    const cron = CronConfigSchema.parse({
      DATABASE_URL: BASE.DATABASE_URL,
      POSTHOG_PERSONAL_API_KEY: 'key',
      POSTHOG_PROJECT_ID: '3',
      RAILWAY_READ_TOKEN: 'token',
      RAILWAY_PROJECT_ID: 'project',
      RAILWAY_ENVIRONMENT_ID: 'env',
      ...R2,
    });
    expect(cron).toMatchObject({
      posthog: { apiKey: 'key', projectId: '3', host: 'https://eu.posthog.com' },
      railway: { token: 'token', projectId: 'project', environmentId: 'env' },
      r2: {
        accountId: 'account',
        bucket: 'bucket',
        accessKeyId: 'access',
        secretAccessKey: 'secret',
      },
      R2_ACCOUNT_ID: 'account',
      R2_BUCKET: 'bucket',
    });
    expect(CronConfigSchema.parse({ DATABASE_URL: BASE.DATABASE_URL })).toMatchObject({
      posthog: undefined,
      railway: undefined,
      r2: undefined,
    });
  });

  it('reads the Recordings service with its R2 bucket all or none, required in production', () => {
    const env = { DATABASE_URL: BASE.DATABASE_URL };
    expect(RecordingsConfigSchema.parse(env)).toMatchObject({
      r2: undefined,
      RECORDINGS_BATCH: 50,
    });
    expect(RecordingsConfigSchema.parse({ ...env, ...R2 }).r2).toEqual({
      accountId: 'account',
      bucket: 'bucket',
      accessKeyId: 'access',
      secretAccessKey: 'secret',
    });
    expect(problems(RecordingsConfigSchema, { ...env, NODE_ENV: 'production' })).toEqual(
      Object.keys(R2).map((name) => `${name}: is required in production`),
    );
  });

  it('refuses the media import without every R2 variable', () => {
    const env = { DATABASE_URL: BASE.DATABASE_URL };
    expect(MediaImportConfigSchema.parse({ ...env, ...R2 }).r2).toEqual({
      accountId: 'account',
      bucket: 'bucket',
      accessKeyId: 'access',
      secretAccessKey: 'secret',
    });
    expect(problems(MediaImportConfigSchema, { ...env, ...R2, R2_BUCKET: '' })).toEqual([
      'R2_BUCKET: is required: the media import puts the files in R2',
    ]);
  });
});

describe('readConfig', () => {
  it('answers the configuration of a right environment', () => {
    expect(readConfig(MigrateConfigSchema, { DATABASE_URL: BASE.DATABASE_URL })).toEqual({
      DATABASE_URL: BASE.DATABASE_URL,
    });
  });

  it('stops the process naming every unset or wrong variable', () => {
    const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('exit');
    });
    try {
      expect(() =>
        readConfig(ServerConfigSchema, { AUTH_SECRET: 'short', TELEGRAM_CHAT_ID: 'x' }),
      ).toThrow('exit');
      expect(exit).toHaveBeenCalledWith(1);
      expect(write).toHaveBeenCalledWith(
        "The backend's environment is missing or wrong:\n" +
          '  DATABASE_URL: is not set\n' +
          '  AUTH_SECRET: must be at least 32 characters\n' +
          '  TELEGRAM_CHAT_ID: must be a numeric chat id\n' +
          'See apps/backend/.env.example.\n',
      );
    } finally {
      write.mockRestore();
      exit.mockRestore();
    }
  });
});
