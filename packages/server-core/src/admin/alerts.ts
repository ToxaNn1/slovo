import type { FeatureSwitch } from '@slovo/contracts';
import type { AlertThresholdKey } from '@slovo/contracts/admin-api';

import type { LimitUsage } from '../services/service-usage';
import type { AccessWrite, Actor, AdminAccess } from './admin-access';

/** What the owner hears of: a Kill switch at once, the rest from a Cron run. */
export type Alert =
  | {
      /** A feature turned off by the Kill switch. */
      readonly kind: 'kill-switch';
      readonly feature: FeatureSwitch;
      /** The Editions the feature was turned off in. */
      readonly editionIds: readonly string[];
      readonly who: Actor;
      readonly reason: string;
    }
  | {
      /** Crash-free sessions of the last 24 hours, in percent, below the threshold. */
      readonly kind: 'crash-free';
      readonly percent: number;
      readonly threshold: number;
    }
  | {
      /** A Sentry issue first seen in the last hour with the threshold's events or more. */
      readonly kind: 'sentry-issue';
      readonly events: number;
      readonly threshold: number;
    }
  | {
      /** A CI run on `main` with failed tests. */
      readonly kind: 'ci-red';
      readonly runId: number;
      readonly sha: string;
      readonly failedTests: readonly string[];
    }
  | {
      /** The backend's 5xx share of the last hour, in percent, above the threshold. */
      readonly kind: 'api-errors';
      readonly percent: number;
      readonly threshold: number;
    }
  | {
      /** People active on a Kyiv day, the threshold's percent or more below the 7 days before. */
      readonly kind: 'activity-drop';
      readonly day: string;
      readonly active: number;
      readonly average: number;
      readonly threshold: number;
    }
  | {
      /** The backend's health check does not answer. */
      readonly kind: 'backend-down';
    }
  | {
      /** An open batch of the content queue with more records than the threshold. */
      readonly kind: 'batch-size';
      readonly batchId: string;
      readonly editionId: string;
      readonly records: number;
      readonly threshold: number;
    }
  | {
      /** More Accounts made in the 24 hours before the run than the threshold. */
      readonly kind: 'new-accounts';
      readonly accounts: number;
      readonly threshold: number;
    }
  | {
      /** The database larger than the threshold, in MB. */
      readonly kind: 'database-size';
      readonly megabytes: number;
      readonly threshold: number;
    }
  | {
      /**
       * A limit of a Service's plan used to 90 % or more in the period: a UTC
       * month `YYYY-MM`, or the billing cycle from its first day `YYYY-MM-DD`.
       */
      readonly kind: 'service-limit';
      readonly service: string;
      readonly period: string;
      readonly usage: LimitUsage;
    }
  | {
      /**
       * The Recordings job stopped for an Edition: its last runs were stuck,
       * the last one because its generator made no file or hit its time limit.
       */
      readonly kind: 'recordings-stalled';
      readonly editionId: string;
      readonly runs: number;
      readonly cause: 'nothing-made' | 'time-limit';
    }
  | {
      /**
       * The alert checks of a Cron run that threw, by name, so the problems
       * they watch raise no alert: those of the Kyiv day's first run with one.
       */
      readonly kind: 'checks-failed';
      readonly checks: readonly string[];
    }
  | {
      /**
       * A Cron run that failed whole. `kept` says whether the alert was kept:
       * kept, it is the only one of its Kyiv day; with the store out of reach
       * too, nothing remembers it and every failed run tells again.
       */
      readonly kind: 'run-failed';
      readonly kept: boolean;
    }
  | {
      /**
       * The sign-in limits of the admin or of the readers refused more than
       * `threshold` requests in an hour: told once an hour (#2731).
       */
      readonly kind: 'sign-in-blocks';
      readonly of: SignInBlockOf;
      readonly threshold: number;
    }
  | {
      /**
       * The emails with a Sign-in code sent to every reader together reached
       * `threshold` in the window, which takes `limit`: told once a window.
       */
      readonly kind: 'code-emails';
      readonly window: CodeEmailWindow;
      readonly threshold: number;
      readonly limit: number;
    };

/** The windows the emails with a Sign-in code are counted in. */
export type CodeEmailWindow = 'hour' | 'day';

/** Whose sign-in a limit refused: an Admin user's or a reader's. */
export type SignInBlockOf = 'admin' | 'reader';

/** Tells the owner of an Alert at once (Telegram in the backend). */
export interface Alerts {
  send(alert: Alert): Promise<void>;
}

/** The numbers of the daily digest at 09:00 Kyiv, of yesterday's Kyiv day. */
export interface Digest {
  readonly day: string;
  /** People active, or `null` while PostHog can't answer. */
  readonly active: number | null;
  readonly visits: number | null;
  /** Crashed sessions of the last 24 hours, or `null` while Sentry can't answer. */
  readonly crashes: number | null;
  /** The newest CI run on `main` of the last 7 days. */
  readonly lastCi: {
    readonly sha: string;
    readonly at: Date;
    readonly failedTests: number;
  } | null;
  readonly openBatches: number;
  readonly openRecords: number;
}

/** A message to the owner's chat. */
export type OwnerMessage =
  | { readonly kind: 'alert'; readonly alert: Alert }
  | { readonly kind: 'digest'; readonly digest: Digest };

/** The owner's Telegram chat: answers whether the message left. */
export interface OwnerChat {
  send(message: OwnerMessage): Promise<boolean>;
}

/** An alert kept for Огляд, with when the owner was told of it. */
export interface KeptAlert {
  readonly id: number;
  readonly at: Date;
  readonly alert: Alert;
  readonly sentAt: Date | null;
}

/** The alerts and digests fired, kept by the backend. */
export interface AlertStore {
  /** Keeps the alert; `null` when an alert of the key is kept already. A `null` key is never a repeat. */
  keep(alert: Alert, at: Date, key: string | null): Promise<number | null>;
  markSent(id: number, at: Date): Promise<void>;
  /** The alerts kept since `since` the owner was not told of yet, oldest first. */
  unsent(since: Date): Promise<readonly KeptAlert[]>;
  /** The newest alerts, at most `limit`, newest first. */
  latest(limit: number): Promise<readonly KeptAlert[]>;
  /** Whether the digest of the Kyiv day was sent. */
  digestSent(day: string): Promise<boolean>;
  keepDigest(day: string, at: Date): Promise<void>;
}

/** The thresholds of Round 14, 5A, and the activity drop in percent. */
export const ALERT_THRESHOLD_DEFAULTS: Readonly<Record<AlertThresholdKey, number>> = {
  crashFree: 99.5,
  issueEvents: 10,
  apiErrors: 2,
  batchRecords: 200,
  activityDrop: 50,
};

/**
 * The thresholds of the backend's growth (#2733), fixed in the code: the
 * owner's thresholds are a closed list of /v1, which a new one would break
 * (ADR 0031).
 */
export const GROWTH_THRESHOLDS = {
  /**
   * New Accounts in 24 hours: far above the sign-ups of a launch day, so it
   * tells of a flood, as from a catch-all mail domain.
   */
  newAccounts: 300,
  /**
   * The database's size in MB. The database is Neon's, billed by the storage
   * it holds, with no fixed volume to fill; `main` is about 280 MB, so this
   * tells of growth well before the bill does.
   */
  databaseMegabytes: 1000,
} as const;

export type AlertThresholds = Readonly<Record<AlertThresholdKey, number>>;

/** The thresholds the owner changed, kept by the backend. */
export interface AlertThresholdStore {
  changed(): Promise<Partial<Record<AlertThresholdKey, number>>>;
  set(key: AlertThresholdKey, value: number): Promise<void>;
}

/** The thresholds in force: the defaults, with the owner's changes over them. */
export async function thresholdsOf(
  store: Pick<AlertThresholdStore, 'changed'>,
): Promise<AlertThresholds> {
  return { ...ALERT_THRESHOLD_DEFAULTS, ...(await store.changed()) };
}

/** The alert thresholds, and their changes logged in the Action log. */
export interface AlertSettings {
  thresholds(): Promise<AlertThresholds>;
  set(key: AlertThresholdKey, value: number, write: AccessWrite): Promise<void>;
}

export function createAlertSettings({
  store,
  admin,
}: {
  store: AlertThresholdStore;
  admin: Pick<AdminAccess, 'log'>;
}): AlertSettings {
  const thresholds = () => thresholdsOf(store);
  return {
    thresholds,
    async set(key, value, { who, reason }) {
      const before = (await thresholds())[key];
      await store.set(key, value);
      await admin.log({
        who,
        what: 'alert-threshold.set',
        before: { key, value: before },
        after: { key, value },
        reason,
        editionId: null,
        batchId: null,
      });
    },
  };
}
