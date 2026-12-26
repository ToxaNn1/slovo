import { adminApiContract, type AdminApiOutputs } from '@slovo/contracts/admin-api';
import { HttpHandler, HttpResponse, type HttpResponseResolver, type JsonBodyType } from 'msw';

import { FIXTURES } from './fixtures';

type Name = Exclude<
  keyof typeof adminApiContract,
  'content' | 'contentQueue' | 'services' | 'feedback'
>;
type ContentName = keyof typeof adminApiContract.content;
type QueueName = keyof typeof adminApiContract.contentQueue;
type ServicesName = keyof typeof adminApiContract.services;
type FeedbackName = keyof typeof adminApiContract.feedback;

interface Route {
  method?: string;
  path?: string;
}

/** The MSW method and path of a contract route: `{param}` becomes `:param`, any origin (the Vite middleware too). */
function mswRoute(route: Route, name: string): { method: string; path: string } {
  const path = `*${(route.path ?? `/${name}`).replace(/\{(\w+)\}/g, ':$1')}`;
  return { method: route.method ?? 'POST', path };
}

/** A handler at a contract route, answering the fixture. */
function routeHandler(route: Route, name: string, fixture: JsonBodyType): HttpHandler {
  const { method, path } = mswRoute(route, name);
  return new HttpHandler(method, path, () => HttpResponse.json(fixture));
}

/**
 * The handler of one procedure, made from the contract: its method and path,
 * answering the fixture, which the contract's output type checks.
 */
function handlerOf<N extends Name>(name: N, fixture: AdminApiOutputs[N]): HttpHandler {
  return routeHandler(adminApiContract[name]['~orpc'].route, name, fixture);
}

/** The handler of one content write procedure, as `handlerOf`. */
function contentHandlerOf<N extends ContentName>(
  name: N,
  fixture: AdminApiOutputs['content'][N],
): HttpHandler {
  return routeHandler(adminApiContract.content[name]['~orpc'].route, name, fixture);
}

/** The handler of one Content queue procedure, as `handlerOf`. */
function queueHandlerOf<N extends QueueName>(
  name: N,
  fixture: AdminApiOutputs['contentQueue'][N],
): HttpHandler {
  return routeHandler(adminApiContract.contentQueue[name]['~orpc'].route, name, fixture);
}

/** The handler of one «Сервіси» procedure, as `handlerOf`. */
function servicesHandlerOf<N extends ServicesName>(
  name: N,
  fixture: AdminApiOutputs['services'][N],
): HttpHandler {
  return routeHandler(adminApiContract.services[name]['~orpc'].route, name, fixture);
}

/** The handler of one «Побажання» procedure, as `handlerOf`. */
function feedbackHandlerOf<N extends FeedbackName>(
  name: N,
  fixture: AdminApiOutputs['feedback'][N],
): HttpHandler {
  return routeHandler(adminApiContract.feedback[name]['~orpc'].route, name, fixture);
}

/** The MSW handlers of every admin API procedure; a new procedure needs a fixture to compile. */
export function mockHandlers(fixtures: AdminApiOutputs = FIXTURES): HttpHandler[] {
  const handlers: Record<Name, HttpHandler> = {
    requestCode: handlerOf('requestCode', fixtures.requestCode),
    verifyCode: handlerOf('verifyCode', fixtures.verifyCode),
    signIn: handlerOf('signIn', fixtures.signIn),
    me: handlerOf('me', fixtures.me),
    sessions: handlerOf('sessions', fixtures.sessions),
    signOut: handlerOf('signOut', fixtures.signOut),
    signOutEverywhere: handlerOf('signOutEverywhere', fixtures.signOutEverywhere),
    recoveryCodesSaved: handlerOf('recoveryCodesSaved', fixtures.recoveryCodesSaved),
    actions: handlerOf('actions', fixtures.actions),
    people: handlerOf('people', fixtures.people),
    invite: handlerOf('invite', fixtures.invite),
    setRole: handlerOf('setRole', fixtures.setRole),
    removePerson: handlerOf('removePerson', fixtures.removePerson),
    agentTokens: handlerOf('agentTokens', fixtures.agentTokens),
    issueAgentToken: handlerOf('issueAgentToken', fixtures.issueAgentToken),
    revokeAgentToken: handlerOf('revokeAgentToken', fixtures.revokeAgentToken),
    listAccounts: handlerOf('listAccounts', fixtures.listAccounts),
    signInCounts: handlerOf('signInCounts', fixtures.signInCounts),
    getAccount: handlerOf('getAccount', fixtures.getAccount),
    anonymousReaders: handlerOf('anonymousReaders', fixtures.anonymousReaders),
    anonymousReader: handlerOf('anonymousReader', fixtures.anonymousReader),
    deleteAccount: handlerOf('deleteAccount', fixtures.deleteAccount),
    status: handlerOf('status', fixtures.status),
    switches: handlerOf('switches', fixtures.switches),
    setRules: handlerOf('setRules', fixtures.setRules),
    setMinimum: handlerOf('setMinimum', fixtures.setMinimum),
    kill: handlerOf('kill', fixtures.kill),
    editions: handlerOf('editions', fixtures.editions),
    analyticsOverview: handlerOf('analyticsOverview', fixtures.analyticsOverview),
    analyticsAudience: handlerOf('analyticsAudience', fixtures.analyticsAudience),
    analyticsContent: handlerOf('analyticsContent', fixtures.analyticsContent),
    analyticsContentUse: handlerOf('analyticsContentUse', fixtures.analyticsContentUse),
    analyticsGames: handlerOf('analyticsGames', fixtures.analyticsGames),
    analyticsScreens: handlerOf('analyticsScreens', fixtures.analyticsScreens),
    analyticsHabits: handlerOf('analyticsHabits', fixtures.analyticsHabits),
    analyticsSnapshots: handlerOf('analyticsSnapshots', fixtures.analyticsSnapshots),
    analyticsOnboarding: handlerOf('analyticsOnboarding', fixtures.analyticsOnboarding),
    analyticsFavoritesAdds: handlerOf('analyticsFavoritesAdds', fixtures.analyticsFavoritesAdds),
    analyticsSearchNotFound: handlerOf('analyticsSearchNotFound', fixtures.analyticsSearchNotFound),
    collectionLinks: handlerOf('collectionLinks', fixtures.collectionLinks),
    analyticsOnboardingChoices: handlerOf(
      'analyticsOnboardingChoices',
      fixtures.analyticsOnboardingChoices,
    ),
    analyticsPickChoices: handlerOf('analyticsPickChoices', fixtures.analyticsPickChoices),
    variantResults: handlerOf('variantResults', fixtures.variantResults),
    readerCounts: handlerOf('readerCounts', fixtures.readerCounts),
    landingVisits: handlerOf('landingVisits', fixtures.landingVisits),
    editionCard: handlerOf('editionCard', fixtures.editionCard),
    development: handlerOf('development', fixtures.development),
    ownerChecks: handlerOf('ownerChecks', fixtures.ownerChecks),
    tickOwnerCheck: handlerOf('tickOwnerCheck', fixtures.tickOwnerCheck),
    addOwnerCheck: handlerOf('addOwnerCheck', fixtures.addOwnerCheck),
    quality: handlerOf('quality', fixtures.quality),
    ciHistory: handlerOf('ciHistory', fixtures.ciHistory),
    pushCiRun: handlerOf('pushCiRun', fixtures.pushCiRun),
    alertThresholds: handlerOf('alertThresholds', fixtures.alertThresholds),
    setAlertThreshold: handlerOf('setAlertThreshold', fixtures.setAlertThreshold),
    latestAlerts: handlerOf('latestAlerts', fixtures.latestAlerts),
    studio: handlerOf('studio', fixtures.studio),
    studioAction: handlerOf('studioAction', fixtures.studioAction),
    setStudioMonthlyLimit: handlerOf('setStudioMonthlyLimit', fixtures.setStudioMonthlyLimit),
  };
  const content = fixtures.content;
  const contentHandlers: Record<ContentName, HttpHandler> = {
    openBatch: contentHandlerOf('openBatch', content.openBatch),
    create: contentHandlerOf('create', content.create),
    edit: contentHandlerOf('edit', content.edit),
    uploadIllustration: contentHandlerOf('uploadIllustration', content.uploadIllustration),
    retire: contentHandlerOf('retire', content.retire),
    flag: contentHandlerOf('flag', content.flag),
    record: contentHandlerOf('record', content.record),
    report: contentHandlerOf('report', content.report),
    records: contentHandlerOf('records', content.records),
    unchecked: contentHandlerOf('unchecked', content.unchecked),
    check: contentHandlerOf('check', content.check),
    checkAll: contentHandlerOf('checkAll', content.checkAll),
    addOtherVoices: contentHandlerOf('addOtherVoices', content.addOtherVoices),
  };
  const queue = fixtures.contentQueue;
  const queueHandlers: Record<QueueName, HttpHandler> = {
    batches: queueHandlerOf('batches', queue.batches),
    batchRecords: queueHandlerOf('batchRecords', queue.batchRecords),
    publishBatch: queueHandlerOf('publishBatch', queue.publishBatch),
    rejectBatch: queueHandlerOf('rejectBatch', queue.rejectBatch),
    withdrawDrafts: queueHandlerOf('withdrawDrafts', queue.withdrawDrafts),
    editDraft: queueHandlerOf('editDraft', queue.editDraft),
    flags: queueHandlerOf('flags', queue.flags),
    resolveFlag: queueHandlerOf('resolveFlag', queue.resolveFlag),
    reports: queueHandlerOf('reports', queue.reports),
    resolveReport: queueHandlerOf('resolveReport', queue.resolveReport),
  };
  const servicesHandlers: Record<ServicesName, HttpHandler> = {
    list: servicesHandlerOf('list', fixtures.services.list),
    entries: servicesHandlerOf('entries', fixtures.services.entries),
    addEntry: servicesHandlerOf('addEntry', fixtures.services.addEntry),
    editEntry: servicesHandlerOf('editEntry', fixtures.services.editEntry),
    deleteEntry: servicesHandlerOf('deleteEntry', fixtures.services.deleteEntry),
    unlockVault: servicesHandlerOf('unlockVault', fixtures.services.unlockVault),
    revealEntry: servicesHandlerOf('revealEntry', fixtures.services.revealEntry),
    copyEntry: servicesHandlerOf('copyEntry', fixtures.services.copyEntry),
    add: servicesHandlerOf('add', fixtures.services.add),
    editMoney: servicesHandlerOf('editMoney', fixtures.services.editMoney),
    usage: servicesHandlerOf('usage', fixtures.services.usage),
    refreshUsage: servicesHandlerOf('refreshUsage', fixtures.services.refreshUsage),
    usdRate: servicesHandlerOf('usdRate', fixtures.services.usdRate),
  };
  return [
    ...Object.values(handlers),
    ...Object.values(contentHandlers),
    ...Object.values(queueHandlers),
    ...Object.values(servicesHandlers),
    feedbackHandlerOf('list', fixtures.feedback.list),
    feedbackHandlerOf('markRead', fixtures.feedback.markRead),
  ];
}

/** Every admin API procedure by name; a grouped one as `content.records`, `services.list`. */
type Outputs = { [N in Name]: AdminApiOutputs[N] } & {
  [N in ContentName as `content.${N}`]: AdminApiOutputs['content'][N];
} & { [N in QueueName as `contentQueue.${N}`]: AdminApiOutputs['contentQueue'][N] } & {
  [N in ServicesName as `services.${N}`]: AdminApiOutputs['services'][N];
} & { [N in FeedbackName as `feedback.${N}`]: AdminApiOutputs['feedback'][N] };
export type Procedure = keyof Outputs;

/** An error answer of an override: the status and the body the API would send. */
export class Refusal {
  readonly response: Response;
  constructor(status: number, body: JsonBodyType) {
    if (status < 400) throw new Error(`A refusal answers 4xx or 5xx, not ${String(status)}`);
    this.response = HttpResponse.json(body, { status });
  }
}

/** An error answer of `status`, with the body the API would send. */
export function refusal(status: number, body: JsonBodyType = {}): Refusal {
  return new Refusal(status, body);
}

type Answer<O> = O | Refusal;
type Resolver<O> = (info: Parameters<HttpResponseResolver>[0]) => Answer<O> | Promise<Answer<O>>;

/** The contract route of a procedure name, read from the contract itself. */
function routeOf(procedure: Procedure): Route {
  let node: unknown = adminApiContract;
  for (const key of procedure.split('.')) {
    node = typeof node === 'object' && node !== null ? Reflect.get(node, key) : undefined;
  }
  const orpc: unknown =
    typeof node === 'object' && node !== null ? Reflect.get(node, '~orpc') : undefined;
  const route: unknown =
    typeof orpc === 'object' && orpc !== null ? Reflect.get(orpc, 'route') : undefined;
  if (typeof route !== 'object' || route === null) throw new Error(`No route for ${procedure}`);
  const method: unknown = Reflect.get(route, 'method');
  const path: unknown = Reflect.get(route, 'path');
  return {
    ...(typeof method === 'string' ? { method } : {}),
    ...(typeof path === 'string' ? { path } : {}),
  };
}

/**
 * A test override of one procedure: its method and path come from the contract,
 * and the resolver answers the procedure's output type, or a `refusal`.
 */
export function override<P extends Procedure>(
  procedure: P,
  resolver: Resolver<Outputs[P]>,
): HttpHandler {
  const { method, path } = mswRoute(routeOf(procedure), procedure.split('.').at(-1) ?? procedure);
  return new HttpHandler(method, path, async (info) => {
    const answer = await resolver(info);
    return answer instanceof Refusal ? answer.response : HttpResponse.json(answer);
  });
}
