import type { AppConfig } from '@slovo/contracts';
import type {
  Alerts,
  AppleRevoker,
  AppleVerifier,
  Clock,
  EasSource,
  Edition,
  GitHubSource,
  GoogleVerifier,
  Mailer,
  PostHogPort,
  NbuPort,
  Random,
  SentryReader,
  UsagePort,
  ServiceVault,
} from '@slovo/server-core';
import type { Logger } from 'pino';

import type { WebAnalyticsPort } from './analytics/web-analytics';
import type { Database } from './database/database';
import type { ErrorReporter } from './error-reporter';
import type { MediaStore } from './media/media-store';
import type { RequestTimings } from './request-timings';
import type { StudioDependencies } from './studio/studio-app';

/** What the backend is built from. A test gives its own. */
export interface AppDependencies {
  readonly database: Database;
  readonly clock: Clock;
  /** Where the ids of new Collection Links come from. */
  readonly random: Random;
  readonly logger: Logger;
  /** The identity of the one app (ADR 0065), read from the AppConfig at start. */
  readonly app: AppConfig;
  /** Every Edition the backend serves, read from the Edition folders at start. */
  readonly editions: readonly Edition[];
  /** Sends the sign-in emails. */
  readonly mailer: Mailer;
  /** Tells the owner of a Kill switch. */
  readonly alerts: Alerts;
  /** Reads the aggregates of the Analytics events, for the admin's Аналітика. */
  readonly posthog: PostHogPort;
  /** The landing site's visits, for the Аналітика's «Лендинг»; none while its token or account is unset. */
  readonly webAnalytics: WebAnalyticsPort | undefined;
  /** The NBU's official rate of the dollar, for «Сервіси»'s money in hryvnias. */
  readonly nbu: NbuPort;
  /** Verifies the Google identity tokens of Google sign-ins. */
  readonly google: GoogleVerifier;
  /** Verifies the Apple identity tokens of Apple sign-ins, for the app's bundle id. */
  readonly apple: AppleVerifier;
  /** Revokes SLOVO at Apple when an Account with Sign in with Apple is deleted. */
  readonly appleRevoker: AppleRevoker;
  /** The repository on GitHub, read for Розробка. */
  readonly github: GitHubSource;
  /** The app's builds on EAS, read for Розробка. */
  readonly eas: EasSource;
  /** Signs the Sessions' tokens. */
  readonly authSecret: string;
  /** Where the unexpected failures (500) are reported. */
  readonly reporter: ErrorReporter;
  /** Where a served request's route pattern, status and time go, for the p95 and the 5xx share. */
  readonly timings: RequestTimings;
  /**
   * How many proxies in front of the backend append to `X-Forwarded-For`,
   * whose addresses it trusts: 0 when nothing is in front of it.
   */
  readonly trustedProxyHops: number;
  /**
   * The value of the `X-Slovo-Edge-Secret` header a Transform Rule of the
   * app's own Cloudflare zone sets on every request it forwards. Set, the
   * backend refuses with 403 every request without it but the health check,
   * and takes the client from `CF-Connecting-IP` (ticket #2223). Unset, it
   * answers every request and takes the client by `trustedProxyHops`.
   */
  readonly edgeSecret: string | undefined;
  /**
   * The SHA-256 fingerprints of the Android app's signing certificates, which
   * the assetlinks.json file names. None serves no file.
   */
  readonly androidCertFingerprints: readonly string[];
  /** Where Якість reads Sentry's numbers. */
  readonly sentry: SentryReader;
  /** Where «Сервіси» reads each Service's usage, by the Service's name. */
  readonly usage: Readonly<Record<string, UsagePort>>;
  /** The Bearer token CI pushes its history with; unset refuses every push. */
  readonly ciToken: string | undefined;
  /** The URL root of the Media Store the snapshot and the Patch name (ADR 0099). */
  readonly mediaBase: string;
  /** The Media Store the content editor keeps Illustrations in (ADR 0099). */
  readonly mediaStore: MediaStore;
  /** The folder of the built owner admin app (apps/admin/dist), served at `/admin`; without it none. */
  readonly adminDist?: string | undefined;
  /** The Vault of the Service entries, under `VAULT_KEY`, or off without it. */
  readonly vault: ServiceVault;
  /** Студія Рупора on its own host (ADR 0219); none while its variables are unset. */
  readonly studio?: StudioDependencies | undefined;
  /**
   * What /docs/openapi.json describes: `public` leaves the admin's procedures
   * out, as a production server does; `full` is every procedure.
   */
  readonly apiDocs: ApiDocs;
}

export type ApiDocs = 'full' | 'public';
