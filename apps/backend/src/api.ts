import { OpenAPIHandler } from '@orpc/openapi/fetch';
import type { ApiDocs } from './app-dependencies';
import type { LandingVisitsReader } from './analytics/web-analytics';
import type { Illustrations } from './content/illustrations';
import { OpenAPIReferencePlugin } from '@orpc/openapi/plugins';
import { implement, ORPCError } from '@orpc/server';
import { ResponseHeadersPlugin, type ResponseHeadersPluginContext } from '@orpc/server/plugins';
import { apiContract } from '@slovo/contracts/api';
import { apiDescriptionOptions } from '@slovo/contracts/api-description';
import type {
  AlertSettings,
  AlertStore,
  Accounts,
  AdminAccess,
  AdminSignIn,
  Clock,
  CollectionLinks,
  AdminAnalytics,
  CommunityCounters,
  DevelopmentOverview,
  Edition,
  EditionRegistry,
  Mailer,
  MistakeReports,
  FeedbackInbox,
  OwnerChecks,
  Quality,
  RateLimits,
  ServiceEntries,
  ServiceStore,
  ServiceMoneyBook,
  ServiceUsage,
  Sync,
  UsdRates,
} from '@slovo/server-core';
import type { Logger } from 'pino';

import { accountProcedures } from './account/account-procedures';
import { adminProcedures } from './admin/admin-procedures';
import type { StudioAdmin } from './studio/admin/studio-admin';
import { collectionLinksProcedures } from './collection-links/collection-links-procedures';
import { contentProcedures } from './content/content-procedures';
import type { ContentStore } from './content/content-store';
import { ReadyAnswer } from './content/ready-bytes';
import type { ContentQueue } from './content/content-queue';
import type { ContentWrites } from './content/content-writes';
import { countersProcedures } from './counters/counters-procedures';
import { reportOf, type ErrorReporter } from './error-reporter';
import { editionProcedures } from './edition/edition-procedures';
import { reportsProcedures } from './reports/reports-procedures';
import { feedbackProcedures } from './feedback/feedback-procedures';
import type { FeedbackList } from './feedback/feedback-store';
import { syncProcedures } from './sync/sync-procedures';

/** What every unexpected failure answers, with status 500: nothing internal (spec #333). */
export const INTERNAL_FAILURE = { code: 'INTERNAL' } as const;

/** What a request knows to tell of an unexpected failure. */
interface FailureContext {
  /** The request's logger, which carries its request id. */
  logger: Logger;
  requestId: string;
  reporter: ErrorReporter;
}

/**
 * Logs an unexpected failure with its stack, and reports it with no personal
 * data (spec #603); a refused request (4xx) is neither.
 */
export function onUnexpectedFailure(
  { logger, requestId, reporter }: FailureContext,
  error: unknown,
): void {
  logger.error({ err: error }, 'unexpected failure');
  reporter.report(reportOf(error, requestId));
}

/** What a request brings to the API. */
interface ApiContext extends ResponseHeadersPluginContext, FailureContext {
  /** The request's headers, where a Session travels. */
  headers: Headers;
  /** The IP address of the request's connection. */
  ip: string;
}

/**
 * The API contract served over HTTP: each procedure at its REST address
 * under `/v1`, and the OpenAPI description at `/docs` (`/docs/openapi.json`
 * for the document itself, the one `describeApi` gives and the repo
 * commits). A procedure answers the error codes the contract lists; anything
 * else is a bare `500 { code: "INTERNAL" }`.
 */
export function createApiHandler({
  apiDocs,
  accounts,
  admin,
  adminAnalytics,
  landingVisits,
  adminSignIn,
  clock,
  collectionLinks,
  communityCounters,
  contentQueue,
  feedback,
  contentStore,
  contentWrites,
  rateLimits,
  illustrations,
  development,
  mediaBase,
  editions,
  mailer,
  mistakeReports,
  ownerChecks,
  quality,
  served,
  services,
  serviceEntries,
  serviceMoney,
  serviceUsage,
  usdRates,
  studioAdmin,
  sync,
}: {
  /** What /docs/openapi.json describes. */
  apiDocs: ApiDocs;
  accounts: Accounts;
  admin: AdminAccess;
  adminAnalytics: AdminAnalytics;
  /** The landing site's visits, for the Аналітика's «Лендинг». */
  landingVisits: LandingVisitsReader;
  adminSignIn: AdminSignIn;
  clock: Clock;
  collectionLinks: CollectionLinks;
  communityCounters: CommunityCounters;
  contentQueue: ContentQueue;
  /** The Feedbacks readers send, and «Побажання», which reads them. */
  feedback: { inbox: FeedbackInbox; list: FeedbackList };
  contentStore: ContentStore;
  contentWrites: ContentWrites;
  /** The windows the snapshot's per-IP limit counts in. */
  rateLimits: RateLimits;
  illustrations: Illustrations;
  development: DevelopmentOverview;
  /** The URL root of the Media Store the snapshot and the Patch name (ADR 0099). */
  mediaBase: string;
  editions: EditionRegistry;
  /** Sends the notice of an admin invite. */
  mailer: Mailer;
  mistakeReports: MistakeReports;
  ownerChecks: OwnerChecks;
  /** Якість, and the token CI pushes its history with. */
  quality: {
    readonly quality: Quality;
    readonly ciToken: string | undefined;
    readonly alertSettings: AlertSettings;
    readonly alertStore: AlertStore;
  };
  /** The Editions the backend serves, as the admin lists them. */
  served: readonly Edition[];
  /** The Services of «Сервіси». */
  services: ServiceStore;
  /** The Service entries of «Сервіси», sealed in the Vault. */
  serviceEntries: ServiceEntries;
  /** What SLOVO pays for the Services, and the Власник's writes of it. */
  serviceMoney: ServiceMoneyBook;
  /** The usage of the Services, read from their providers. */
  serviceUsage: ServiceUsage;
  /** The NBU rate «Сервіси» counts the money in hryvnias at. */
  usdRates: UsdRates;
  /** The admin's «Студія» block; none while Студія Рупора is off. */
  studioAdmin: StudioAdmin | undefined;
  sync: Sync;
}) {
  const router = implement(apiContract)
    .$context<ApiContext>()
    .router({
      account: accountProcedures(accounts),
      admin: adminProcedures({
        admin,
        signIn: adminSignIn,
        editions,
        served,
        contentWrites,
        liveEntries: contentStore.entries,
        illustrations,
        mailer,
        development,
        contentQueue,
        feedback: feedback.list,
        clock,
        ownerChecks,
        analytics: adminAnalytics,
        landingVisits,
        ...quality,
        accounts,
        services,
        serviceEntries,
        serviceMoney,
        serviceUsage,
        usdRates,
        studio: studioAdmin,
      }),
      collectionLinks: collectionLinksProcedures(collectionLinks),
      content: contentProcedures(editions, contentStore, mediaBase, { rateLimits, clock }),
      counters: countersProcedures(communityCounters),
      edition: editionProcedures(editions, clock),
      feedback: feedbackProcedures(feedback.inbox, accounts),
      reports: reportsProcedures(mistakeReports, accounts),
      sync: syncProcedures(sync, accounts),
    });
  return new OpenAPIHandler(router, {
    interceptors: [
      async (options) => {
        try {
          return await options.next();
        } catch (error) {
          if (error instanceof ReadyAnswer) {
            const { status, headers, body } = error;
            return { matched: true, response: { status, headers: { ...headers }, body } };
          }
          // A refused request (4xx), or a failure the contract lists, is an answer.
          if (error instanceof ORPCError && (error.status < 500 || error.defined)) throw error;
          onUnexpectedFailure(options.context, error);
          return {
            matched: true,
            response: { status: 500, headers: {}, body: INTERNAL_FAILURE },
          };
        }
      },
    ],
    plugins: [
      new ResponseHeadersPlugin(),
      new OpenAPIReferencePlugin({
        docsPath: '/docs',
        specPath: '/docs/openapi.json',
        docsTitle: apiDescriptionOptions.specGenerateOptions.info.title,
        ...apiDescriptionOptions,
        specGenerateOptions: {
          ...apiDescriptionOptions.specGenerateOptions,
          // The admin's procedures are no one else's to read.
          filter: ({ path }) => apiDocs === 'full' || path[0] !== 'admin',
        },
        renderDocsHtml: docsHtml,
      }),
    ],
  });
}

/**
 * The viewer of /docs, one exact version of Scalar's standalone bundle, which
 * the browser runs only if it hashes to `integrity`: the page shares its
 * origin with /admin, so a changed file on the CDN must not run there. A new
 * version takes its new hash (`openssl dgst -sha384 -binary standalone.js |
 * openssl base64 -A`, from the npm tarball).
 */
const DOCS_SCRIPT = {
  url: 'https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.78.1/dist/browser/standalone.js',
  integrity: 'sha384-HVpqul+lojb2wwVK554SYr5rD2XqgJZqkYKGl4MyZarBSg+rHR9F0x1LVgzgj7JZ',
} as const;

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** JSON that cannot close the inline script it stands in. */
const scriptJson = (value: unknown) =>
  JSON.stringify(value)
    .replace(/&/g, '\\u0026')
    .replace(/'/g, '\\u0027')
    .replace(/</g, '\\u003C')
    .replace(/>/g, '\\u003E')
    .replace(/\//g, '\\u002F');

/** The /docs page: the plugin's own Scalar page, with the pinned and hashed script. */
function docsHtml(
  _specUrl: string,
  title: string,
  head: string,
  _scriptUrl: string,
  config: Record<string, unknown> | undefined,
  spec: unknown,
): string {
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
    ${head}
  </head>
  <body>
    <div id="app"></div>
    <script src="${DOCS_SCRIPT.url}" integrity="${DOCS_SCRIPT.integrity}" crossorigin="anonymous"></script>
    <script>
      const scalarConfig = ${scriptJson({ content: JSON.stringify(spec), ...config })}
      Scalar.createApiReference('#app', scalarConfig)
    </script>
  </body>
</html>
`;
}
