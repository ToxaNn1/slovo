import { EDITIONS_DIR } from '@slovo/language-pack/edition';
import { z } from 'zod';

import type { MailTransport } from './account/mailer';
import { STUDIO_HASH_PATTERN } from './studio/studio-password';

/**
 * The `AUTH_SECRET` of `.env.example`, which anyone can read: a backend that
 * signed its Sessions with it would sign them with no secret (ADR 0030).
 */
const EXAMPLE_AUTH_SECRET = 'replace-with-at-least-32-random-characters';

/** The studio's host when `STUDIO_HOST` does not name another. */
export const DEFAULT_STUDIO_HOST = 'studio.slovoapp.org';

/** An empty variable, as a host's form may leave it, counts as unset. */
function emptyAsUnset<Schema extends z.ZodType>(schema: Schema) {
  return z.preprocess((value) => (value === '' ? undefined : value), schema);
}

/** A variable that may stay unset, an empty one included. */
function unsetWhenEmpty<Schema extends z.ZodType>(schema: Schema) {
  return emptyAsUnset(schema.optional());
}

/**
 * The ZeptoMail token and sender a production backend must be given: without
 * the token the emails go to Mailpit (`compose.yaml`), which a host lacks.
 */
const PRODUCTION_MAIL_VARIABLES = ['ZEPTOMAIL_TOKEN', 'MAIL_FROM'] as const;

/** The Vault's key: 32 bytes in base64, as `openssl rand -base64 32` makes it. */
const VaultKeySchema = unsetWhenEmpty(
  z
    .string()
    .regex(/^[A-Za-z0-9+/]{43}=$/, 'must be 32 bytes in base64: openssl rand -base64 32')
    .transform((key) => Buffer.from(key, 'base64')),
);

/** Refuses a VAULT_KEY that is the AUTH_SECRET: rotating one must never touch the other. */
function refineVaultKey(
  { AUTH_SECRET, VAULT_KEY }: { AUTH_SECRET: string; VAULT_KEY?: Buffer | undefined },
  context: z.RefinementCtx,
): void {
  // A VAULT_KEY that failed its own check reaches here unparsed.
  if (Buffer.isBuffer(VAULT_KEY) && VAULT_KEY.toString('base64') === AUTH_SECRET) {
    context.addIssue({
      code: 'custom',
      path: ['VAULT_KEY'],
      message: 'must not be the AUTH_SECRET',
    });
  }
}

/** Every variable the server reads at start. `.env.example` lists them. */
const ServerVariablesSchema = z.object({
  // `production` on a host: the server then refuses to send to Mailpit.
  // Unset, development, except on Railway, which must name it (#2731): a
  // forgotten variable never turns the production checks off.
  NODE_ENV: z.enum(['development', 'test', 'production']).optional(),
  // `staging` on the Staging Deployment (ADR 0168): no Analytics, no Media
  // Store write, Sentry environment `staging`. Unset, the Deployment.
  DEPLOYMENT: emptyAsUnset(z.enum(['production', 'staging']).default('production')),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, error: 'must be a postgres:// URL' }),
  // The sign-in emails go over ZeptoMail's HTTPS API: its email
  // endpoint, https:// only, in the EU data centre by default, and the Send
  // Mail token of its Agent. No token sends them to Mailpit instead.
  ZEPTOMAIL_API_URL: unsetWhenEmpty(
    z.url({ protocol: /^https$/, error: 'must be an https:// URL' }),
  ),
  ZEPTOMAIL_TOKEN: unsetWhenEmpty(z.string().min(1)),
  // Mailpit's web address, whose send API takes the emails while
  // ZEPTOMAIL_TOKEN is unset; unset, http://localhost:8025.
  MAILPIT_URL: unsetWhenEmpty(z.url({ error: 'must be a URL' })),
  AUTH_SECRET: z
    .string()
    .min(32, 'must be at least 32 characters')
    .refine(
      (secret) => secret !== EXAMPLE_AUTH_SECRET,
      'is the example value; make your own: openssl rand -base64 32',
    ),
  // The address the sign-in emails come from; the Edition names the sender.
  // Unset, no-reply@slovo.app.
  MAIL_FROM: unsetWhenEmpty(z.email({ error: 'must be an email address' })),
  // The OAuth client ids of SLOVO at Google, comma-separated: each app's iOS
  // client id and the web client id, the audience of Android's tokens
  // (ADR 0047). A Google identity token must name one as its audience.
  // Empty, or unset, turns Google sign-in off.
  GOOGLE_CLIENT_IDS: z
    .string()
    .default('')
    .transform((ids) =>
      ids
        .split(',')
        .map((id) => id.trim())
        .filter((id) => id !== ''),
    ),
  // The SHA-256 fingerprints of the certificates the Android app is signed
  // with, comma-separated, as Play Console's App signing page shows them
  // (the upload key's and Google's app signing key's). The backend's
  // assetlinks.json names them, so Android opens the Collection Links in the
  // app. Empty, or unset, serves no assetlinks.json.
  ANDROID_CERT_FINGERPRINTS: z
    .string()
    .default('')
    .transform((list) =>
      list
        .split(',')
        .map((fingerprint) => fingerprint.trim().toUpperCase())
        .filter((fingerprint) => fingerprint !== ''),
    )
    .pipe(
      z.array(
        z
          .string()
          .regex(
            /^[0-9A-F]{2}(:[0-9A-F]{2}){31}$/,
            'must be SHA-256 fingerprints, 32 hex pairs joined by colons',
          ),
      ),
    ),
  // SLOVO's Sign in with Apple key from the Apple Developer portal: the team
  // id, the key id and the .p8 file's contents. The backend revokes SLOVO at
  // Apple with it when an Account with Apple is deleted (App Store Review
  // Guideline 5.1.1(v)). All three or none; unset, nothing is revoked.
  APPLE_TEAM_ID: unsetWhenEmpty(
    z.string().regex(/^[A-Z0-9]{10}$/, 'must be the 10-character team id'),
  ),
  APPLE_KEY_ID: unsetWhenEmpty(
    z.string().regex(/^[A-Z0-9]{10}$/, 'must be the 10-character key id'),
  ),
  APPLE_PRIVATE_KEY: unsetWhenEmpty(z.string().min(1)),
  // Where the backend reports its unexpected failures (spec #603). Empty, or
  // unset, reports nothing; the repository holds no real DSN. Only https://,
  // so no report crosses the network in the clear.
  SENTRY_DSN: unsetWhenEmpty(
    z.url({ protocol: /^https$/, error: 'must be an https:// Sentry DSN' }),
  ),
  // PostHog's query API, for the admin's Аналітика (spec #1709): a personal
  // API key with the read-only `query` scope, the project's id and its host.
  // Unset, the Аналітика answers «PostHog недоступний»; the repository holds no key.
  POSTHOG_PERSONAL_API_KEY: unsetWhenEmpty(z.string()),
  POSTHOG_PROJECT_ID: unsetWhenEmpty(z.string().regex(/^\d+$/, 'must be a project number')),
  POSTHOG_HOST: unsetWhenEmpty(z.url({ protocol: /^https$/, error: 'must be an https:// URL' })),
  // Розробка's reads (spec #1709). A read-only fine-grained GitHub token and
  // an EAS read token; unset, that block of the admin answers unavailable.
  GITHUB_TOKEN: unsetWhenEmpty(z.string()),
  GITHUB_REPOSITORY: z
    .string()
    .regex(/^[\w.-]+\/[\w.-]+$/, 'must be owner/name')
    .default('ToxaNn1/slovo'),
  EXPO_TOKEN: unsetWhenEmpty(z.string()),
  // The EAS project of the one app (apps/mobile/app.config.ts).
  EAS_PROJECT_ID: z.string().min(1).default('e2401ef2-2a47-407e-b0ff-03706421b71c'),
  // Якість reads Sentry's REST API with this token (scopes org:read,
  // project:read, event:read); unset, Якість shows Sentry unavailable.
  SENTRY_AUTH_TOKEN: unsetWhenEmpty(z.string().min(1)),
  // The Sentry organization's slug, and the numeric ids of the app's and the
  // backend's projects.
  SENTRY_ORG: unsetWhenEmpty(z.string().min(1)),
  SENTRY_APP_PROJECT: unsetWhenEmpty(z.string().regex(/^\d+$/, 'must be a numeric project id')),
  SENTRY_BACKEND_PROJECT: unsetWhenEmpty(z.string().regex(/^\d+$/, 'must be a numeric project id')),
  // The Bearer token CI pushes its history with; unset, every push
  // is refused.
  CI_HISTORY_TOKEN: unsetWhenEmpty(z.string().min(32, 'must be at least 32 characters')),
  // The Telegram bot that tells the owner of alerts and the daily digest, and
  // the owner's chat id, the only chat it writes to; unset, alerts are kept
  // for Огляд and logged.
  TELEGRAM_BOT_TOKEN: unsetWhenEmpty(z.string().min(1)),
  TELEGRAM_CHAT_ID: unsetWhenEmpty(z.string().regex(/^-?\d+$/, 'must be a numeric chat id')),
  // The backend's health URL the Cron service checks; unset, it is not checked.
  BACKEND_HEALTH_URL: unsetWhenEmpty(z.url()),
  // «Сервіси» reads the backend's and the Crons' state and the month's spend
  // from Railway's GraphQL API with this token. Railway sets the
  // project's and the environment's ids itself. Unset, those blocks answer
  // «не вдалося прочитати».
  RAILWAY_READ_TOKEN: unsetWhenEmpty(z.string().min(1)),
  RAILWAY_PROJECT_ID: unsetWhenEmpty(z.string().min(1)),
  RAILWAY_ENVIRONMENT_ID: unsetWhenEmpty(z.string().min(1)),
  // The Аналітика's «Лендинг» reads the landing site's visits from
  // Cloudflare Web Analytics with this token (Account > Account Analytics >
  // Read) on the account. Unset, the card says it is not set up.
  CLOUDFLARE_ANALYTICS_TOKEN: unsetWhenEmpty(z.string().min(1)),
  CLOUDFLARE_ACCOUNT_ID: unsetWhenEmpty(
    z.string().regex(/^[0-9a-f]{32}$/, 'must be a Cloudflare account id'),
  ),
  // How many proxies in front of the backend append to X-Forwarded-For, whose
  // addresses it trusts (ADR 0030): 0 when nothing is in front, as in local
  // Docker; 1 behind Railway's proxy; 2 with Cloudflare in front of it, where
  // the address before the last counts only when the last is Cloudflare's.
  // Production refuses 0.
  TRUSTED_PROXY_HOPS: z.coerce
    .number()
    .int('must be a whole number')
    .min(0, 'must be 0 or more')
    .max(2, 'must be 2 or less')
    .default(0),
  // The value of the `X-Slovo-Edge-Secret` header that a Transform Rule of
  // the app's own Cloudflare zone sets on every request (docs/deploy.md).
  // Set, every request without it but the health check is refused with 403,
  // and the client is `CF-Connecting-IP`, so a request sent straight to
  // Railway, another zone or a Worker can neither reach the API nor name a
  // client of its choosing (ticket #2223). Unset, the backend answers every
  // request. Needs TRUSTED_PROXY_HOPS=2.
  EDGE_SECRET: unsetWhenEmpty(z.string().min(32, 'must be 32 characters or more')),
  // 0 takes any free port.
  PORT: z.coerce.number().int().min(0).max(65535).default(8787),
  // The folder that holds one folder per Edition.
  EDITIONS_DIR: z.string().min(1).default(EDITIONS_DIR),
  // The URL root of the Media Store the snapshot and the Patch name (ADR
  // 0099), with no trailing slash: one setting moves it to media.<domain>.
  MEDIA_BASE: unsetWhenEmpty(
    z
      .url({ error: 'must be a URL' })
      .refine((url) => !url.endsWith('/'), 'must not end with a slash'),
  ),
  // «Сервіси» reads usage with these; unset, that Service's block
  // says it cannot be read. A Neon API key and the project's id: the reads go
  // to Neon's management API, never to the database. A Cloudflare API token
  // with Account Analytics: Read, on the R2 account and bucket below.
  NEON_API_KEY: unsetWhenEmpty(z.string().min(1)),
  NEON_PROJECT_ID: unsetWhenEmpty(z.string().min(1)),
  CLOUDFLARE_API_TOKEN: unsetWhenEmpty(z.string().min(1)),
  // The Cloudflare R2 bucket of the Media Store and an API token's S3 keys
  // with write access to it; all four or none, required in production. Unset,
  // the backend and the Recordings command keep their files in memory, which
  // suits development only.
  R2_ACCOUNT_ID: unsetWhenEmpty(z.string().min(1)),
  R2_BUCKET: unsetWhenEmpty(z.string().min(1)),
  R2_ACCESS_KEY_ID: unsetWhenEmpty(z.string().min(1)),
  R2_SECRET_ACCESS_KEY: unsetWhenEmpty(z.string().min(1)),
  // The Python and the model the Recording generator runs; the defaults are
  // where recordings.Dockerfile puts them.
  RECORDINGS_PYTHON: emptyAsUnset(z.string().min(1).default('/opt/recordings/venv/bin/python')),
  RECORDINGS_MODEL_DIR: emptyAsUnset(z.string().min(1).default('/opt/recordings/model')),
  // The same for the generator's HolosTTS engine, which reads Соломія.
  RECORDINGS_HOLOS_PYTHON: emptyAsUnset(
    z.string().min(1).default('/opt/recordings/holos-venv/bin/python'),
  ),
  RECORDINGS_HOLOS_MODEL_DIR: emptyAsUnset(
    z.string().min(1).default('/opt/recordings/holos-model'),
  ),
  // The most Words one run of the Recordings job records per Edition. The
  // owner raises it for a run from his laptop that records a backlog.
  RECORDINGS_BATCH: emptyAsUnset(z.coerce.number().int().min(1).max(5000).default(50)),
  // The key of the Vault that seals the Service entries of «Сервіси»: 32 random bytes in base64, `openssl rand -base64 32`, apart from
  // AUTH_SECRET. Unset, the Vault is off and no entry is written. Lost, the
  // sealed entries are lost: the owner keeps a copy outside Railway.
  VAULT_KEY: VaultKeySchema,
  // The deployment Railway runs; a new one lets a stopped Recordings job try
  // again. Unset outside Railway.
  RAILWAY_DEPLOYMENT_ID: emptyAsUnset(z.string().min(1).default('local')),
  // Студія Рупора (ADR 0219), off while STUDIO_PASSWORD_HASH is unset. The
  // shared password's scrypt hash (`pnpm --filter backend studio:hash`); the
  // «Студія» Anthropic API key; the shared Telegram group the bot posts to
  // (TELEGRAM_BOT_TOKEN's bot); the `studio-render` service and its shared
  // secret, both or neither (neither: every Render is made in the browser);
  // and the studio's host, studio.slovoapp.org unless set. STUDIO_ENABLED
  // switches it on or off with its variables set; unset, it is off in
  // production (the studio is postponed) and on elsewhere.
  STUDIO_ENABLED: unsetWhenEmpty(z.enum(['true', 'false'])),
  STUDIO_PASSWORD_HASH: unsetWhenEmpty(
    z.string().regex(STUDIO_HASH_PATTERN, 'must be a hash of pnpm --filter backend studio:hash'),
  ),
  STUDIO_ANTHROPIC_API_KEY: unsetWhenEmpty(z.string().min(1)),
  STUDIO_TELEGRAM_GROUP_ID: unsetWhenEmpty(
    z.string().regex(/^-?\d+$/, 'must be a numeric chat id'),
  ),
  STUDIO_RENDER_URL: unsetWhenEmpty(z.url({ protocol: /^https?$/ })),
  STUDIO_RENDER_SECRET: unsetWhenEmpty(z.string().min(32, 'must be at least 32 characters')),
  STUDIO_HOST: emptyAsUnset(
    z
      .string()
      .regex(/^[a-z0-9.-]+$/, 'must be a lower-case host name')
      .default(DEFAULT_STUDIO_HOST),
  ),
});

/** The studio's variables but its host; any of them set without the password's hash is a mistake. */
const STUDIO_VARIABLES = [
  'STUDIO_PASSWORD_HASH',
  'STUDIO_ANTHROPIC_API_KEY',
  'STUDIO_TELEGRAM_GROUP_ID',
  'STUDIO_RENDER_URL',
  'STUDIO_RENDER_SECRET',
] as const;
type StudioVariables = Partial<Record<(typeof STUDIO_VARIABLES)[number], string | undefined>>;

/** Off with none of the studio's variables; on, it needs its key, and the render service both or neither. */
function refineStudio(variables: StudioVariables, context: z.RefinementCtx): void {
  const set = STUDIO_VARIABLES.filter((name) => variables[name] !== undefined);
  if (set.length === 0) return;
  const issue = (name: (typeof STUDIO_VARIABLES)[number], message: string) => {
    context.addIssue({ code: 'custom', path: [name], message });
  };
  if (variables.STUDIO_PASSWORD_HASH === undefined) {
    issue('STUDIO_PASSWORD_HASH', `must be set with ${set.join(', ')}`);
  }
  if (variables.STUDIO_ANTHROPIC_API_KEY === undefined) {
    issue('STUDIO_ANTHROPIC_API_KEY', 'must be set with STUDIO_PASSWORD_HASH');
  }
  if (
    (variables.STUDIO_RENDER_URL === undefined) !==
    (variables.STUDIO_RENDER_SECRET === undefined)
  ) {
    const unset =
      variables.STUDIO_RENDER_URL === undefined ? 'STUDIO_RENDER_URL' : 'STUDIO_RENDER_SECRET';
    issue(unset, 'STUDIO_RENDER_URL and STUDIO_RENDER_SECRET are set both or neither');
  }
}

/** Whether the studio is mounted: as STUDIO_ENABLED says, else everywhere but production. */
function studioEnabled(
  STUDIO_ENABLED: 'true' | 'false' | undefined,
  NODE_ENV: string | undefined,
): boolean {
  return STUDIO_ENABLED === undefined ? NODE_ENV !== 'production' : STUDIO_ENABLED === 'true';
}

/** The studio's settings, or none while it is off. */
function studioOf({
  enabled,
  STUDIO_PASSWORD_HASH,
  STUDIO_ANTHROPIC_API_KEY,
  STUDIO_TELEGRAM_GROUP_ID,
  STUDIO_RENDER_URL,
  STUDIO_RENDER_SECRET,
  STUDIO_HOST,
}: StudioVariables & { enabled: boolean; STUDIO_HOST: string }) {
  if (!enabled || STUDIO_PASSWORD_HASH === undefined || STUDIO_ANTHROPIC_API_KEY === undefined)
    return undefined;
  return {
    host: STUDIO_HOST,
    passwordHash: STUDIO_PASSWORD_HASH,
    anthropicKey: STUDIO_ANTHROPIC_API_KEY,
    telegramGroupId: STUDIO_TELEGRAM_GROUP_ID,
    render:
      STUDIO_RENDER_URL === undefined || STUDIO_RENDER_SECRET === undefined
        ? undefined
        : { url: STUDIO_RENDER_URL, secret: STUDIO_RENDER_SECRET },
  };
}

const R2_VARIABLES = [
  'R2_ACCOUNT_ID',
  'R2_BUCKET',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
] as const;

const APPLE_KEY_VARIABLES = ['APPLE_TEAM_ID', 'APPLE_KEY_ID', 'APPLE_PRIVATE_KEY'] as const;

type AppleKeyVariables = Partial<Record<(typeof APPLE_KEY_VARIABLES)[number], string | undefined>>;

/** Names each variable of the Apple key that is unset while another one is set. */
function refineAppleKey(variables: AppleKeyVariables, context: z.RefinementCtx): void {
  const unset = APPLE_KEY_VARIABLES.filter((name) => variables[name] === undefined);
  if (unset.length === APPLE_KEY_VARIABLES.length) return;
  for (const name of unset) {
    context.addIssue({
      code: 'custom',
      path: [name],
      message: 'is required with the other Apple key variables',
    });
  }
}

/** The Sign in with Apple key, not yet imported, or none while its variables are unset. */
function appleKeyOf({ APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY }: AppleKeyVariables) {
  return APPLE_TEAM_ID === undefined ||
    APPLE_KEY_ID === undefined ||
    APPLE_PRIVATE_KEY === undefined
    ? undefined
    : { teamId: APPLE_TEAM_ID, keyId: APPLE_KEY_ID, privateKey: APPLE_PRIVATE_KEY };
}

/** Where a development backend serves its Media Store from, MEDIA_BASE unset. */
const DEVELOPMENT_MEDIA_BASE = 'http://localhost:8787/media';

type R2Variables = Partial<Record<(typeof R2_VARIABLES)[number], string | undefined>>;

/**
 * The variables the Staging Deployment must not be given (ADR 0168): with
 * them it could send Analytics queries or write to the Media Store.
 */
const STAGING_REFUSED_VARIABLES = [
  ...R2_VARIABLES,
  'POSTHOG_PERSONAL_API_KEY',
  'POSTHOG_PROJECT_ID',
  'POSTHOG_HOST',
] as const;

/** Names each R2 variable that is unset when production needs it, or when another one is set. */
function refineR2(
  variables: R2Variables & { NODE_ENV?: string | undefined },
  context: z.RefinementCtx,
): void {
  const unset = R2_VARIABLES.filter((name) => variables[name] === undefined);
  const production = variables.NODE_ENV === 'production';
  if (!production && unset.length === R2_VARIABLES.length) return;
  for (const name of unset) {
    context.addIssue({
      code: 'custom',
      path: [name],
      message: production ? 'is required in production' : 'is required with the other R2 variables',
    });
  }
}

/** The R2 bucket's options, or none while its variables are unset. */
function r2Of({ R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY }: R2Variables) {
  return R2_ACCOUNT_ID === undefined ||
    R2_BUCKET === undefined ||
    R2_ACCESS_KEY_ID === undefined ||
    R2_SECRET_ACCESS_KEY === undefined
    ? undefined
    : {
        accountId: R2_ACCOUNT_ID,
        bucket: R2_BUCKET,
        accessKeyId: R2_ACCESS_KEY_ID,
        secretAccessKey: R2_SECRET_ACCESS_KEY,
      };
}

/** The options of PostHog's query API, or none while its key or project is unset. */
function posthogOf({
  POSTHOG_PERSONAL_API_KEY,
  POSTHOG_PROJECT_ID,
  POSTHOG_HOST,
}: {
  POSTHOG_PERSONAL_API_KEY?: string | undefined;
  POSTHOG_PROJECT_ID?: string | undefined;
  POSTHOG_HOST?: string | undefined;
}) {
  return POSTHOG_PERSONAL_API_KEY === undefined || POSTHOG_PROJECT_ID === undefined
    ? undefined
    : {
        apiKey: POSTHOG_PERSONAL_API_KEY,
        projectId: POSTHOG_PROJECT_ID,
        host: POSTHOG_HOST ?? 'https://eu.posthog.com',
      };
}

/** The Railway project and environment «Сервіси» reads, or none while any of them is unset. */
function railwayOf({
  RAILWAY_READ_TOKEN,
  RAILWAY_PROJECT_ID,
  RAILWAY_ENVIRONMENT_ID,
}: {
  RAILWAY_READ_TOKEN?: string | undefined;
  RAILWAY_PROJECT_ID?: string | undefined;
  RAILWAY_ENVIRONMENT_ID?: string | undefined;
}) {
  return RAILWAY_READ_TOKEN === undefined ||
    RAILWAY_PROJECT_ID === undefined ||
    RAILWAY_ENVIRONMENT_ID === undefined
    ? undefined
    : {
        token: RAILWAY_READ_TOKEN,
        projectId: RAILWAY_PROJECT_ID,
        environmentId: RAILWAY_ENVIRONMENT_ID,
      };
}

/** The landing site's Web Analytics account and token, or none while either is unset. */
function webAnalyticsOf({
  CLOUDFLARE_ANALYTICS_TOKEN,
  CLOUDFLARE_ACCOUNT_ID,
}: {
  CLOUDFLARE_ANALYTICS_TOKEN?: string | undefined;
  CLOUDFLARE_ACCOUNT_ID?: string | undefined;
}) {
  return CLOUDFLARE_ANALYTICS_TOKEN === undefined || CLOUDFLARE_ACCOUNT_ID === undefined
    ? undefined
    : { token: CLOUDFLARE_ANALYTICS_TOKEN, accountId: CLOUDFLARE_ACCOUNT_ID };
}

/** Where the emails go: ZeptoMail with a token, otherwise Mailpit. */
function mailOf({
  ZEPTOMAIL_API_URL,
  ZEPTOMAIL_TOKEN,
  MAILPIT_URL,
  MAIL_FROM,
}: {
  ZEPTOMAIL_API_URL?: string | undefined;
  ZEPTOMAIL_TOKEN?: string | undefined;
  MAILPIT_URL?: string | undefined;
  MAIL_FROM?: string | undefined;
}): MailTransport {
  const from = MAIL_FROM ?? 'no-reply@slovo.app';
  return ZEPTOMAIL_TOKEN === undefined
    ? { kind: 'mailpit', url: MAILPIT_URL ?? 'http://localhost:8025', from }
    : {
        kind: 'zeptomail',
        apiUrl: ZEPTOMAIL_API_URL ?? 'https://api.zeptomail.eu/v1.1/email',
        token: ZEPTOMAIL_TOKEN,
        from,
      };
}

/**
 * Whether the server runs on Railway, which sets these variables on every
 * Deployment; `local` is RAILWAY_DEPLOYMENT_ID's own default off it.
 */
function onRailway(variables: {
  RAILWAY_DEPLOYMENT_ID: string;
  RAILWAY_PROJECT_ID?: string | undefined;
  RAILWAY_ENVIRONMENT_ID?: string | undefined;
}): boolean {
  return (
    variables.RAILWAY_DEPLOYMENT_ID !== 'local' ||
    variables.RAILWAY_PROJECT_ID !== undefined ||
    variables.RAILWAY_ENVIRONMENT_ID !== undefined
  );
}

/**
 * The environment the server reads at start, with the mail settings gathered
 * into the transport of the mail client.
 */
export const ServerConfigSchema = ServerVariablesSchema.superRefine((variables, context) => {
  if (variables.NODE_ENV === 'production') {
    for (const name of [...PRODUCTION_MAIL_VARIABLES, 'MEDIA_BASE'] as const) {
      if (variables[name] === undefined) {
        context.addIssue({ code: 'custom', path: [name], message: 'must be set in production' });
      }
    }
    // With no trusted hop every reader shares the proxy's address, and so one
    // limit per IP (ADR 0030).
    if (variables.TRUSTED_PROXY_HOPS === 0) {
      context.addIssue({
        code: 'custom',
        path: ['TRUSTED_PROXY_HOPS'],
        message: 'must be 1 or more in production',
      });
    }
    // Without the edge secret a Cloudflare Worker of any zone can reach the
    // backend through Cloudflare and name the client of its choosing (#2731).
    if (variables.TRUSTED_PROXY_HOPS === 2 && variables.EDGE_SECRET === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['EDGE_SECRET'],
        message: 'must be set in production with TRUSTED_PROXY_HOPS=2',
      });
    }
  }
  if (variables.NODE_ENV === undefined && onRailway(variables)) {
    context.addIssue({ code: 'custom', path: ['NODE_ENV'], message: 'must be set on Railway' });
  }
  if (variables.EDGE_SECRET !== undefined && variables.TRUSTED_PROXY_HOPS !== 2) {
    context.addIssue({
      code: 'custom',
      path: ['EDGE_SECRET'],
      message: 'needs TRUSTED_PROXY_HOPS=2',
    });
  }
  refineVaultKey(variables, context);
  refineAppleKey(variables, context);
  refineStudio(variables, context);
  if (variables.DEPLOYMENT === 'staging') {
    // It reads the Media Store's public URLs only, so it needs no R2 keys.
    for (const name of STAGING_REFUSED_VARIABLES) {
      if (variables[name] !== undefined) {
        context.addIssue({
          code: 'custom',
          path: [name],
          message: 'must not be set on the Staging Deployment',
        });
      }
    }
    return;
  }
  refineR2(variables, context);
}).transform(
  ({
    NODE_ENV,
    ZEPTOMAIL_API_URL,
    ZEPTOMAIL_TOKEN,
    MAILPIT_URL,
    MAIL_FROM,
    POSTHOG_PERSONAL_API_KEY,
    POSTHOG_PROJECT_ID,
    POSTHOG_HOST,
    MEDIA_BASE,
    R2_ACCOUNT_ID,
    R2_BUCKET,
    R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY,
    RAILWAY_READ_TOKEN,
    RAILWAY_PROJECT_ID,
    RAILWAY_ENVIRONMENT_ID,
    CLOUDFLARE_ANALYTICS_TOKEN,
    CLOUDFLARE_ACCOUNT_ID,
    APPLE_TEAM_ID,
    APPLE_KEY_ID,
    APPLE_PRIVATE_KEY,
    STUDIO_ENABLED,
    STUDIO_PASSWORD_HASH,
    STUDIO_ANTHROPIC_API_KEY,
    STUDIO_TELEGRAM_GROUP_ID,
    STUDIO_RENDER_URL,
    STUDIO_RENDER_SECRET,
    STUDIO_HOST,
    ...rest
  }) => ({
    ...rest,
    // A production server describes no admin procedure at /docs/openapi.json.
    apiDocs: NODE_ENV === 'production' ? ('public' as const) : ('full' as const),
    studio: studioOf({
      enabled: studioEnabled(STUDIO_ENABLED, NODE_ENV),
      STUDIO_PASSWORD_HASH,
      STUDIO_ANTHROPIC_API_KEY,
      STUDIO_TELEGRAM_GROUP_ID,
      STUDIO_RENDER_URL,
      STUDIO_RENDER_SECRET,
      STUDIO_HOST,
    }),
    appleKey: appleKeyOf({ APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY }),
    railway: railwayOf({ RAILWAY_READ_TOKEN, RAILWAY_PROJECT_ID, RAILWAY_ENVIRONMENT_ID }),
    webAnalytics: webAnalyticsOf({ CLOUDFLARE_ANALYTICS_TOKEN, CLOUDFLARE_ACCOUNT_ID }),
    posthog: posthogOf({ POSTHOG_PERSONAL_API_KEY, POSTHOG_PROJECT_ID, POSTHOG_HOST }),
    mediaBase: MEDIA_BASE ?? DEVELOPMENT_MEDIA_BASE,
    r2: r2Of({ R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY }),
    mail: mailOf({ ZEPTOMAIL_API_URL, ZEPTOMAIL_TOKEN, MAILPIT_URL, MAIL_FROM }),
  }),
);

export type ServerConfig = z.output<typeof ServerConfigSchema>;

/** The environment the migrate and reports commands read. */
export const MigrateConfigSchema = ServerVariablesSchema.pick({ DATABASE_URL: true });

/** The Telegram bot of the owner's alerts, read by the server and every command that alerts. */
export const TelegramConfigSchema = ServerVariablesSchema.pick({
  TELEGRAM_BOT_TOKEN: true,
  TELEGRAM_CHAT_ID: true,
});

export type TelegramConfig = z.infer<typeof TelegramConfigSchema>;

/** What a Cron command tells its failed run with: Sentry and the owner's Telegram bot. */
export const CommandFailureConfigSchema = ServerVariablesSchema.pick({
  SENTRY_DSN: true,
  DEPLOYMENT: true,
  TELEGRAM_BOT_TOKEN: true,
  TELEGRAM_CHAT_ID: true,
});

export type CommandFailureConfig = z.infer<typeof CommandFailureConfigSchema>;

/** The environment the Quote check service's `pnpm quote-check` reads. */
export const QuoteCheckConfigSchema = ServerVariablesSchema.pick({
  DATABASE_URL: true,
  SENTRY_DSN: true,
  DEPLOYMENT: true,
  TELEGRAM_BOT_TOKEN: true,
  TELEGRAM_CHAT_ID: true,
});

/** The environment the Cron service's `pnpm cron` reads. */
export const CronConfigSchema = ServerVariablesSchema.pick({
  DATABASE_URL: true,
  EDITIONS_DIR: true,
  POSTHOG_PERSONAL_API_KEY: true,
  POSTHOG_PROJECT_ID: true,
  POSTHOG_HOST: true,
  SENTRY_AUTH_TOKEN: true,
  SENTRY_ORG: true,
  SENTRY_APP_PROJECT: true,
  SENTRY_BACKEND_PROJECT: true,
  // A failed run is reported to Sentry.
  SENTRY_DSN: true,
  DEPLOYMENT: true,
  TELEGRAM_BOT_TOKEN: true,
  TELEGRAM_CHAT_ID: true,
  BACKEND_HEALTH_URL: true,
  // The usage ports' keys: the 90 % Alert reads what «Сервіси» shows.
  RAILWAY_READ_TOKEN: true,
  RAILWAY_PROJECT_ID: true,
  RAILWAY_ENVIRONMENT_ID: true,
  NEON_API_KEY: true,
  NEON_PROJECT_ID: true,
  GITHUB_TOKEN: true,
  GITHUB_REPOSITORY: true,
  CLOUDFLARE_API_TOKEN: true,
  R2_ACCOUNT_ID: true,
  R2_BUCKET: true,
  // The studio's cleanup deletes its невдалі videos from the bucket.
  R2_ACCESS_KEY_ID: true,
  R2_SECRET_ACCESS_KEY: true,
}).transform(
  ({
    POSTHOG_PERSONAL_API_KEY,
    POSTHOG_PROJECT_ID,
    POSTHOG_HOST,
    RAILWAY_READ_TOKEN,
    RAILWAY_PROJECT_ID,
    RAILWAY_ENVIRONMENT_ID,
    R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY,
    ...rest
  }) => ({
    ...rest,
    posthog: posthogOf({ POSTHOG_PERSONAL_API_KEY, POSTHOG_PROJECT_ID, POSTHOG_HOST }),
    railway: railwayOf({ RAILWAY_READ_TOKEN, RAILWAY_PROJECT_ID, RAILWAY_ENVIRONMENT_ID }),
    r2: r2Of({
      R2_ACCOUNT_ID: rest.R2_ACCOUNT_ID,
      R2_BUCKET: rest.R2_BUCKET,
      R2_ACCESS_KEY_ID,
      R2_SECRET_ACCESS_KEY,
    }),
  }),
);

/** The environment the Recordings service's `pnpm recordings` reads. */
export const RecordingsConfigSchema = ServerVariablesSchema.pick({
  NODE_ENV: true,
  DATABASE_URL: true,
  EDITIONS_DIR: true,
  R2_ACCOUNT_ID: true,
  R2_BUCKET: true,
  R2_ACCESS_KEY_ID: true,
  R2_SECRET_ACCESS_KEY: true,
  RECORDINGS_PYTHON: true,
  RECORDINGS_MODEL_DIR: true,
  RECORDINGS_HOLOS_PYTHON: true,
  RECORDINGS_HOLOS_MODEL_DIR: true,
  RECORDINGS_BATCH: true,
  RAILWAY_DEPLOYMENT_ID: true,
  TELEGRAM_BOT_TOKEN: true,
  TELEGRAM_CHAT_ID: true,
  // A failed run is reported to Sentry.
  SENTRY_DSN: true,
  DEPLOYMENT: true,
})
  .superRefine(refineR2)
  .transform(({ R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, ...rest }) => ({
    ...rest,
    r2: r2Of({ R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY }),
  }));

/** An R2 variable the media import can't run without. */
const requiredR2 = emptyAsUnset(
  z.string({ error: 'is required: the media import puts the files in R2' }).min(1),
);

/**
 * The environment `pnpm import-media` reads: the database and the R2 bucket,
 * every R2 variable required, so the files never land in a memory store.
 */
export const MediaImportConfigSchema = ServerVariablesSchema.pick({
  DATABASE_URL: true,
  EDITIONS_DIR: true,
})
  .extend({
    R2_ACCOUNT_ID: requiredR2,
    R2_BUCKET: requiredR2,
    R2_ACCESS_KEY_ID: requiredR2,
    R2_SECRET_ACCESS_KEY: requiredR2,
  })
  .transform(({ R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, ...rest }) => ({
    ...rest,
    r2: {
      accountId: R2_ACCOUNT_ID,
      bucket: R2_BUCKET,
      accessKeyId: R2_ACCESS_KEY_ID,
      secretAccessKey: R2_SECRET_ACCESS_KEY,
    },
  }));

/** The environment the publish command reads. */
export const PublishConfigSchema = ServerVariablesSchema.pick({
  DATABASE_URL: true,
  EDITIONS_DIR: true,
  TELEGRAM_BOT_TOKEN: true,
  TELEGRAM_CHAT_ID: true,
});

/**
 * Reads a configuration from the environment, or stops the process with a
 * message that names every missing or wrong variable.
 */
export function readConfig<Schema extends z.ZodType>(
  schema: Schema,
  env: NodeJS.ProcessEnv,
): z.output<Schema> {
  const result = schema.safeParse(env);
  if (result.success) return result.data;
  const problems = result.error.issues.map((issue) => {
    const name = issue.path.join('.');
    return `  ${name}: ${env[name] === undefined ? 'is not set' : issue.message}`;
  });
  process.stderr.write(
    `The backend's environment is missing or wrong:\n${problems.join('\n')}\n` +
      'See apps/backend/.env.example.\n',
  );
  process.exit(1);
}
