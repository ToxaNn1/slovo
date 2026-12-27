import {
  createAccounts,
  createAdminAccess,
  createServiceEntries,
  createSignInBlocks,
  createAlertSettings,
  createOwnerChecks,
  createAdminSignIn,
  createQuality,
  createServiceUsage,
  createCodeEmails,
  createCollectionLinks,
  createAdminAnalytics,
  createCommunityCounters,
  createDevelopment,
  createMistakeReports,
  createFeedbackInbox,
  createSync,
  createServiceMoneyBook,
  createUsdRates,
} from '@slovo/server-core';

import { createLandingVisits } from './analytics/web-analytics';
import { createIllustrations } from './content/illustrations';
import { createSignInCounts } from './account/sign-in-counts';
import { createAuthenticator } from './account/authenticator';
import { adminCodeEmail } from './admin/admin-mail';
import { createAdminStore, createSecretVault, hashToken, hmacSha1 } from './admin/admin-store';
import { createContentStore } from './content/content-store';
import { createContentQueue } from './content/content-queue';
import { createSnapshotBodies } from './content/snapshot-response';
import { createContentWrites } from './content/content-writes';
import { createOwnerCheckStore } from './admin/owner-check-store';
import { createServiceEntryStore } from './services/service-entry-store';
import { createServiceMoneyStore } from './services/service-money-store';
import { createUsdRateStore } from './services/usd-rate-store';
import { createServiceStore } from './services/service-store';
import { createCiRunStore } from './quality/ci-run-store';
import { createAlertStore, createAlertThresholdStore } from './alerts/alert-store';
import { createApiHandler } from './api';
import type { AppDependencies } from './app-dependencies';
import { createCollectionLinkStore } from './collection-links/collection-link-store';
import { createCounterStore } from './counters/counter-store';
import { createEditions } from './edition/editions';
import { createRateLimits } from './rate-limits';
import { createMistakeReportStore } from './reports/mistake-report-store';
import { createFeedbackStore } from './feedback/feedback-store';
import { createUserRecords } from './sync/user-records';
import { createStudioAdmin } from './studio/admin/studio-admin';
import { createStudioAuth } from './studio/auth/studio-auth';

/**
 * Builds every part behind the API contract from the backend's dependencies:
 * the API's handler, and the parts the routes beside it share with it.
 */
export function createAppApi({
  database,
  clock,
  random,
  logger,
  app: appConfig,
  editions,
  mailer,
  alerts,
  posthog,
  webAnalytics,
  nbu,
  google,
  apple,
  appleRevoker,
  github,
  eas,
  authSecret,
  sentry,
  usage,
  ciToken,
  mediaBase,
  mediaStore,
  vault,
  studio,
  apiDocs,
}: AppDependencies) {
  const editionRegistry = createEditions({ database, clock, editions, alerts });
  const rateLimits = createRateLimits(database, { secret: authSecret });
  const studioAuth =
    studio === undefined
      ? undefined
      : createStudioAuth({ database, clock, passwordHash: studio.passwordHash });
  const userRecords = createUserRecords(database);
  const authenticator = createAuthenticator(database, { secret: authSecret, logger });
  const signInCounts = createSignInCounts(database, logger);
  const signInBlocks = createSignInBlocks({
    rateLimits,
    clock,
    alerts,
    onAlertFailed: (error) => {
      logger.error({ err: error }, 'sign-in blocks alert not sent');
    },
  });
  const codeEmails = createCodeEmails({
    rateLimits,
    clock,
    alerts,
    onAlertFailed: (error) => {
      logger.error({ err: error }, 'code emails alert not sent');
    },
  });
  const accounts = createAccounts({
    editions: editionRegistry,
    authenticator,
    google,
    apple,
    appleRevoker,
    bundleId: appConfig.bundleId,
    mailer,
    rateLimits,
    signInCounts,
    signInBlocks,
    codeEmails,
    records: userRecords,
    clock,
  });
  const contentStore = createContentStore({ database, clock, editions: editionRegistry });
  const sync = createSync({
    editions: editionRegistry,
    records: userRecords,
    rateLimits,
    clock,
  });
  const feedbackStore = createFeedbackStore(database);
  const mistakeReports = createMistakeReports({
    editions: editionRegistry,
    store: createMistakeReportStore(database),
    rateLimits,
    clock,
  });
  const counterStore = createCounterStore(database, logger);
  const communityCounters = createCommunityCounters({
    editions: editionRegistry,
    store: counterStore,
    rateLimits,
    signInCounts,
    clock,
  });
  const collectionLinks = createCollectionLinks({
    editions: editionRegistry,
    store: createCollectionLinkStore(database),
    rateLimits,
    clock,
    random,
    domain: appConfig.domain,
  });
  const adminStore = createAdminStore(database);
  const admin = createAdminAccess({ store: adminStore, clock, random, hash: hashToken });
  // The admin's own sign-in: only the mailer and the limits' table are shared
  // with the Account's (ADR 0088).
  const adminSignIn = createAdminSignIn({
    store: adminStore,
    clock,
    random,
    hash: hashToken,
    mailer,
    rateLimits,
    signInBlocks,
    hmacSha1,
    vault: createSecretVault(authSecret),
    codeEmail: adminCodeEmail,
    onCodeNotSent: (error) => {
      logger.error({ err: error }, 'admin sign-in code not sent');
    },
  });
  const adminAnalytics = createAdminAnalytics({
    posthog,
    counters: counterStore,
    links: createCollectionLinkStore(database),
    accounts: authenticator,
    records: userRecords,
    clock,
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  });
  const contentWrites = createContentWrites({ database, clock, random, editions: editionRegistry });
  const api = createApiHandler({
    apiDocs,
    accounts,
    admin,
    adminAnalytics,
    adminSignIn,
    clock,
    landingVisits: createLandingVisits({ source: webAnalytics, clock }),
    collectionLinks,
    communityCounters,
    contentQueue: createContentQueue({ database, clock }),
    feedback: {
      inbox: createFeedbackInbox({
        editions: editionRegistry,
        store: feedbackStore,
        rateLimits,
        clock,
      }),
      list: feedbackStore,
    },
    contentStore,
    contentWrites,
    rateLimits,
    illustrations: createIllustrations({
      database,
      clock,
      editions: editionRegistry,
      mediaStore,
      mediaBase,
    }),
    development: createDevelopment({ github, eas, clock }),
    mediaBase,
    editions: editionRegistry,
    mailer,
    mistakeReports,
    ownerChecks: createOwnerChecks({ store: createOwnerCheckStore(database), clock, admin }),
    quality: {
      quality: createQuality({ sentry, ciRuns: createCiRunStore(database), rateLimits, clock }),
      ciToken,
      alertSettings: createAlertSettings({ store: createAlertThresholdStore(database), admin }),
      alertStore: createAlertStore(database),
    },
    served: editions,
    services: createServiceStore(database),
    serviceEntries: createServiceEntries({
      store: createServiceEntryStore(database),
      vault,
      admin,
      clock,
    }),
    serviceMoney: createServiceMoneyBook({
      services: createServiceStore(database),
      store: createServiceMoneyStore(database),
      clock,
      admin,
    }),
    serviceUsage: createServiceUsage({ ports: usage, clock }),
    usdRates: createUsdRates({ nbu, store: createUsdRateStore(database, clock), clock }),
    studioAdmin: studioAuth && createStudioAdmin({ database, auth: studioAuth }),
    sync,
  });
  return {
    api,
    admin,
    collectionLinks,
    contentStore,
    snapshotBodies: createSnapshotBodies(contentStore, mediaBase),
    rateLimits,
    studioAuth,
  };
}

/** The API's handler and the parts the routes beside it share with it. */
export type AppApi = ReturnType<typeof createAppApi>;
