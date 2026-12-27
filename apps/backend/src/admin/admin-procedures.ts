import { implement } from '@orpc/server';
import { apiContract } from '@slovo/contracts/api';
import type {
  Accounts,
  AlertSettings,
  AlertStore,
  AdminAccess,
  AdminAnalytics,
  AdminSignIn,
  DevelopmentOverview,
  Edition,
  EditionRegistry,
  Mailer,
  OwnerChecks,
  Quality,
  ServiceEntries,
  ServiceStore,
  ServiceMoneyBook,
  ServiceUsage,
  UsdRates,
  Clock,
} from '@slovo/server-core';

import type { LiveEntries } from '../analytics/pick-choice-names';
import type { LandingVisitsReader } from '../analytics/web-analytics';
import type { ContentQueue } from '../content/content-queue';
import type { ContentWrites } from '../content/content-writes';
import type { Illustrations } from '../content/illustrations';
import { servicesProcedures } from '../services/services-procedures';
import type { StudioAdmin } from '../studio/admin/studio-admin';
import { accountsProcedures } from './admin-procedures-accounts';
import { alertsProcedures } from './admin-procedures-alerts';
import { analyticsProcedures } from './admin-procedures-analytics';
import { contentProcedures } from './admin-procedures-content';
import { contentQueueProcedures } from './admin-procedures-content-queue';
import { feedbackProcedures } from './admin-procedures-feedback';
import type { FeedbackList } from '../feedback/feedback-store';
import { developmentProcedures } from './admin-procedures-development';
import { editionsProcedures } from './admin-procedures-editions';
import type { AdminRequest } from './admin-procedures-parts';
import { qualityProcedures } from './admin-procedures-quality';
import { securityProcedures } from './admin-procedures-security';
import { signInProcedures } from './admin-procedures-sign-in';
import { studioProcedures } from './admin-procedures-studio';
import { switchesProcedures } from './admin-procedures-switches';
import { admission } from './admission';

/** What the admin API reads and writes. */
export interface AdminDependencies {
  readonly admin: AdminAccess;
  readonly signIn: AdminSignIn;
  readonly editions: EditionRegistry;
  /** The Editions the backend serves, as the admin lists them. */
  readonly served: readonly Edition[];
  readonly contentWrites: ContentWrites;
  /** The live Entries of an Edition by their ids, which «Вибір відповіді» names its rows from. */
  readonly liveEntries: LiveEntries;
  readonly illustrations: Illustrations;
  readonly mailer: Mailer;
  readonly development: DevelopmentOverview;
  readonly contentQueue: ContentQueue;
  /** «Побажання»: the Feedbacks readers sent. */
  readonly feedback: FeedbackList;
  readonly clock: Clock;
  readonly ownerChecks: OwnerChecks;
  readonly analytics: AdminAnalytics;
  /** The landing site's visits from Cloudflare Web Analytics. */
  readonly landingVisits: LandingVisitsReader;
  /** The readers' Accounts, which a Власник finds and deletes by email. */
  readonly accounts: Accounts;
  readonly quality: Quality;
  /** The token CI pushes its history with. */
  readonly ciToken: string | undefined;
  readonly alertSettings: AlertSettings;
  readonly alertStore: AlertStore;
  /** The Services of «Сервіси». */
  readonly services: ServiceStore;
  /** The Service entries of «Сервіси», sealed in the Vault. */
  readonly serviceEntries: ServiceEntries;
  /** What SLOVO pays for the Services, and the Власник's writes of it. */
  readonly serviceMoney: ServiceMoneyBook;
  /** The usage of the Services, read from their providers. */
  readonly serviceUsage: ServiceUsage;
  /** The NBU rate «Сервіси» counts the money in hryvnias at. */
  readonly usdRates: UsdRates;
  /** The «Студія» block of Студія Рупора; none while the studio is off. */
  readonly studio: StudioAdmin | undefined;
}

/**
 * The admin API (ADR 0088). Who may call each procedure, and whether it
 * writes, is declared once in `ADMISSION` and admitted before the handler
 * runs (ADR 0198); a handler reads its caller from the context. Each part
 * owns the procedures of one section of the Owner admin; this wires them.
 */
export function adminProcedures({
  admin,
  signIn,
  editions,
  served,
  contentWrites,
  liveEntries,
  illustrations,
  mailer,
  development,
  contentQueue,
  feedback,
  clock,
  ownerChecks,
  analytics,
  landingVisits,
  accounts,
  quality,
  ciToken,
  alertSettings,
  alertStore,
  services,
  serviceEntries,
  studio,
  serviceMoney,
  serviceUsage,
  usdRates,
}: AdminDependencies) {
  const admit = admission({ admin, signIn, ciToken });
  const os = implement(apiContract.admin)
    .$context<AdminRequest>()
    .use(async ({ context, path, procedure, next }) =>
      next({
        context: { caller: await admit(path, context.headers, procedure['~orpc'].errorMap) },
      }),
    );

  return os.router({
    ...signInProcedures({ signIn }),
    ...securityProcedures({ admin, signIn, mailer }),
    ...accountsProcedures({ accounts, contentQueue }),
    ...alertsProcedures({ alertSettings, alertStore }),
    ...studioProcedures({ studio }),
    status: os.status.handler(() => ({ on: true as const })),
    ...switchesProcedures({ editions }),
    ...analyticsProcedures({ analytics, landingVisits, served, editions, liveEntries }),
    ...editionsProcedures({ served }),
    services: servicesProcedures({
      store: services,
      entries: serviceEntries,
      signIn,
      book: serviceMoney,
      usdRates,
      usage: serviceUsage,
    }),
    content: contentProcedures({ contentWrites, illustrations }),
    contentQueue: contentQueueProcedures({ contentWrites, contentQueue, alertSettings }),
    feedback: feedbackProcedures({ feedback, clock }),
    ...developmentProcedures({ development, ownerChecks }),
    ...qualityProcedures({ quality, served }),
  });
}
