import { FeatureSwitchesSchema } from '@slovo/contracts';
import { type AdminApiOutputs, type RecentCiRun, supportCodeOf } from '@slovo/contracts/admin-api';

import {
  ADDED_SERVICE,
  SENTRY_USAGE,
  SERVICE_COSTS,
  SERVICE_ENTRIES,
  SERVICE_USAGE,
  SERVICES,
  USD_RATE,
} from './services-fixtures';

/** Every feature on, but one off and one the Edition hasn't got. */
const STATES = FeatureSwitchesSchema.parse({
  ...Object.fromEntries(FeatureSwitchesSchema.keyof().options.map((feature) => [feature, 'on'])),
  contentUpdates: 'off',
  mistakeReports: 'unavailable',
});

const SWITCHES = {
  states: STATES,
  rules: [
    {
      id: 'android-beta',
      editionId: 'uk',
      feature: 'game',
      order: 0,
      verdict: 'off',
      targets: { platform: 'android' },
    },
    {
      id: 'rule-timed',
      editionId: 'uk',
      feature: 'gameTimed',
      order: 0,
      verdict: { variants: ['a', 'b'] },
      targets: {},
    },
  ],
  minimums: {},
} satisfies AdminApiOutputs['switches'];

/** 13:58 in Kyiv. */
const ANALYTICS_FETCHED_AT = '2026-11-08T11:58:00.000Z';

const BATCH_ID = '00000000-0000-4000-8000-000000000000';
const WRITTEN = {
  status: 'published',
  id: 'w_a1',
  recordVersion: 2,
  contentVersion: 2,
  batchId: BATCH_ID,
} satisfies AdminApiOutputs['content']['create'];

const FETCHED_AT = '2026-11-08T10:00:00.000Z';

/** A Word as the content editor reads it. */
export const WORD_FIELDS = {
  kind: 'word',
  id: 'w_a1',
  lemma: 'обруч',
  stress: [3],
  partOfSpeech: 'noun',
  gender: 'masculine',
  primaryDefinition: 'Зігнута кільцем смуга.',
  extraDefinitions: [],
  examples: [],
  synonyms: [],
  antonyms: [],
  registers: [],
  categoryId: 'old-crafts',
  rarity: 3,
  sources: [{ title: 'СУМ' }],
  correctionIds: [],
  retired: false,
};

/** The fields of a Word whose primary Definition is long enough to carry a Short Definition. */
export const LONG_WORD = {
  lemma: 'шпарка',
  primaryDefinition:
    'Вузька щілина між дошками паркану, у стіні чи в підлозі, крізь яку видно, що діється з того боку.',
  shortDefinition: 'Вузька щілина в стіні',
};

/** What `pnpm dev:admin --mock` and the screen tests answer, one per procedure. */
/** The Content queue's one Batch: an Агент's, held for the owner (ADR 0220). */
export const QUEUE_BATCH = {
  id: BATCH_ID,
  editionId: 'uk',
  author: 'claude-content',
  createdAt: '2026-11-08T08:00:00.000Z',
  description: 'Старі ремесла, хвиля 3',
  added: 3,
  changed: 2,
  overLimit: false,
  revision: 'batch-1',
} satisfies AdminApiOutputs['contentQueue']['batches']['batches'][number];

/** The Content queue's one Mistake Report. */
export const QUEUE_REPORT = {
  id: '0b9c3f0e-6a52-4c39-9f3e-2f1d7c1a5b11',
  editionId: 'uk',
  entryId: 'w_b2',
  type: 'stress',
  comment: 'Наголос на другому складі.',
  appVersion: '0.8.0',
  contentVersion: 2,
  receivedAt: '2026-11-07T20:00:00.000Z',
  round: null,
  entry: {
    kind: 'word',
    fields: {
      id: 'w_b2',
      lemma: 'обрій',
      stress: [0],
      partOfSpeech: 'noun',
      primaryDefinition: 'Лінія, де небо ніби сходиться з землею.',
      rarity: 2,
    },
    retired: false,
  },
  accountEmail: 'reader@example.com',
} satisfies AdminApiOutputs['contentQueue']['reports']['reports'][number];

/** An open Owner check, the base of the fixtures. */
const OPEN_CHECK = {
  id: 1,
  version: '0.9',
  text: 'Пошук знаходить слово.',
  addedBy: 'pnpm admin check add',
  addedAt: '2026-11-01T10:00:00.000Z',
  ticked: null,
};

/** The one Account of the fixture, as the Account page reads it. */
export const ACCOUNT: NonNullable<AdminApiOutputs['getAccount']['account']> = {
  id: '7d3c1f0e-5b6a-4c2d-9e8f-1a2b3c4d5e6f',
  email: 'reader@example.com',
  createdAt: '2026-10-01T09:00:00.000Z',
  signInMethods: ['google'],
  sessions: [
    { startedAt: '2026-11-20T08:00:00.000Z', lastUsedAt: '2026-11-28T18:30:00.000Z' },
    { startedAt: '2026-10-01T09:00:00.000Z', lastUsedAt: '2026-10-02T07:15:00.000Z' },
  ],
  editions: [
    {
      editionId: 'uk',
      records: [
        { key: 'favorites.w_a1', value: '2026-11-01T10:00:00.000Z', changedAt: 1 },
        {
          key: 'collections.c1',
          value: { name: 'Для подорожі', createdAt: '2026-11-01T10:00:00.000Z' },
          changedAt: 2,
        },
        { key: 'collectionEntries.c1.w_a1', value: '2026-11-01T10:01:00.000Z', changedAt: 3 },
        { key: 'collectionEntries.c1.w_e5', value: '2026-11-01T10:02:00.000Z', changedAt: 4 },
        { key: 'hidden.w_c3', value: '2026-11-02T10:00:00.000Z', changedAt: 5 },
        {
          key: 'knowledge.w_b2',
          value: { mark: 'known', step: null, reviewDay: null, learned: false },
          changedAt: 6,
        },
        {
          key: 'knowledge.w_d4',
          value: { mark: 'unknown', step: 1, reviewDay: '2026-11-03', learned: false },
          changedAt: 7,
        },
        {
          key: 'xp.x0',
          value: {
            kind: 'xp',
            date: '2026-10-30',
            at: '2026-10-30T10:00:00.000Z',
            source: 'quick-question',
            amount: 7,
          },
          changedAt: 8,
        },
        {
          key: 'xp.r0',
          value: { kind: 'reset', date: '2026-10-31', at: '2026-10-31T10:00:00.000Z' },
          changedAt: 9,
        },
        {
          key: 'xp.x1',
          value: {
            kind: 'xp',
            date: '2026-11-01',
            at: '2026-11-01T10:00:00.000Z',
            source: 'quick-question',
            amount: 15,
          },
          changedAt: 10,
        },
        {
          key: 'xp.x2',
          value: {
            kind: 'xp',
            date: '2026-11-02',
            at: '2026-11-02T10:00:00.000Z',
            source: 'quick-question',
            amount: 5,
          },
          changedAt: 11,
        },
        {
          key: 'xp.g1',
          value: {
            kind: 'word-goal',
            date: '2026-11-01',
            at: '2026-11-01T09:00:00.000Z',
            goal: 25,
          },
          changedAt: 12,
        },
        {
          key: 'xp.f1',
          value: { kind: 'freeze', date: '2026-11-03', at: '2026-11-04T08:00:00.000Z' },
          changedAt: 13,
        },
        {
          key: 'xp.b1',
          value: { kind: 'break', date: '2026-11-05', at: '2026-11-05T08:00:00.000Z', days: 3 },
          changedAt: 14,
        },
        {
          key: 'xp.bd1',
          value: {
            kind: 'badge',
            date: '2026-11-02',
            at: '2026-11-02T10:00:00.000Z',
            badge: 'streak-7',
          },
          changedAt: 15,
        },
        { key: 'settings.theme', value: 'dark', changedAt: 16 },
        {
          key: 'history.w_a1',
          value: { seenAt: '2026-11-01T10:00:00.000Z', wordOfTheDay: false },
          changedAt: 17,
        },
      ],
      // w_e5 is named in a Collection and no longer in the content database.
      entries: [
        { id: 'w_a1', kind: 'word', fields: WORD_FIELDS, retired: false },
        {
          id: 'w_b2',
          kind: 'word',
          fields: { ...WORD_FIELDS, lemma: 'обрій' },
          retired: false,
        },
        { id: 'w_c3', kind: 'word', fields: { ...WORD_FIELDS, lemma: 'вир' }, retired: false },
        {
          id: 'w_d4',
          kind: 'word',
          fields: { ...WORD_FIELDS, ...LONG_WORD },
          retired: false,
        },
      ],
    },
  ],
};

/** The last 20 CI runs on `main`, newest first, as on the board: 17 green, 2 red, the newest running. */
const RECENT_CI: RecentCiRun[] = 'ooooofoooooooofoooor'
  .split('')
  .map((mark, index): RecentCiRun => {
    const url = `https://github.com/ToxaNn1/slovo/actions/runs/${String(index + 1)}`;
    if (mark === 'r') return { state: 'pending', url };
    const finishedAt = new Date(Date.UTC(2026, 10, 7, index)).toISOString();
    return { state: mark === 'o' ? 'success' : 'failure', url, finishedAt };
  })
  .reverse();
/** The counts of the Kyiv days to 08.11.2026, oldest first, today last. */
const daysTo8Nov = (counts: readonly number[]) =>
  counts.map((count, index) => ({
    date: new Date(Date.UTC(2026, 10, 8 - (counts.length - 1 - index))).toISOString().slice(0, 10),
    count,
  }));

export const FIXTURES: AdminApiOutputs = {
  requestCode: { sent: true },
  verifyCode: {
    next: 'enrol',
    secret: 'JBSWY3DPEHPK3PXP',
    otpauthUrl: 'otpauth://totp/SLOVO%20Admin:owner%40example.com?secret=JBSWY3DPEHPK3PXP',
    recoveryCodes: ['k7Qm2xPa', 'Zr4tLw9e'],
  },
  signIn: { email: 'owner@example.com', role: 'owner' },
  me: { email: 'owner@example.com', role: 'owner' },
  sessions: {
    sessions: [
      {
        createdAt: '2026-11-01T09:00:00.000Z',
        lastSeenAt: '2026-11-08T10:00:00.000Z',
        current: true,
      },
      {
        createdAt: '2026-10-20T18:30:00.000Z',
        lastSeenAt: '2026-11-02T21:15:00.000Z',
        current: false,
      },
    ],
  },
  signOut: { signedOut: true },
  signOutEverywhere: { signedOut: true },
  recoveryCodesSaved: { saved: true },
  actions: {
    total: 1,
    perDay: daysTo8Nov([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]),
    actions: [
      {
        at: '2026-11-08T09:30:00.000Z',
        who: { kind: 'command', command: 'switches off' },
        what: 'switches.kill',
        before: [],
        after: [
          { id: 'kill', verdict: 'off', targets: {}, editionId: 'uk', feature: 'game', order: 0 },
        ],
        reason: 'the Game loses scores',
        editionId: 'uk',
      },
    ],
  },
  people: {
    people: [
      { email: 'owner@example.com', role: 'owner', signedInYet: true },
      { email: 'editor@example.com', role: 'admin', signedInYet: false },
    ],
  },
  invite: { invited: true },
  setRole: { changed: true },
  removePerson: { removed: true },
  agentTokens: {
    tokens: [
      {
        name: 'claude-content',
        createdAt: '2026-11-01T09:00:00.000Z',
        revokedAt: null,
        actionsPerDay: daysTo8Nov([0, 0, 0, 1, 0, 0, 1]),
        requestsPerDay: daysTo8Nov([0, 1, 0, 2, 1, 0, 1]),
      },
    ],
  },
  issueAgentToken: {
    name: 'claude-batches',
    token: 'slovo_agent_4fJk9QmZr2Lw8xPaT7eYb3NcVd6HsUoG1iKqMnBy',
  },
  revokeAgentToken: { revoked: true },
  listAccounts: {
    accounts: [
      {
        id: '7d3c1f0e-5b6a-4c2d-9e8f-1a2b3c4d5e6f',
        email: 'reader@example.com',
        createdAt: '2026-10-01T09:00:00.000Z',
        signInMethods: ['google'],
      },
    ],
    total: 1,
    signupsPerDay: daysTo8Nov([0, 0, 0, 0, 2, 0, 0]),
    signInMethodCounts: { code: 2, apple: 1, google: 0 },
  },
  anonymousReaders: {
    readers: [
      {
        installId: '3f9a1c7e-2b4d-4e6f-8a1b-5c7d9e0f2a4b',
        supportCode: supportCodeOf('3f9a1c7e-2b4d-4e6f-8a1b-5c7d9e0f2a4b'),
        editionIds: ['uk'],
        firstSeenAt: '2026-10-12T07:30:00.000Z',
        lastSeenAt: '2026-11-08T18:45:00.000Z',
        visits: 14,
        events: 386,
        platform: 'ios',
      },
    ],
    total: 1,
    fetchedAt: '2026-11-08T19:00:00.000Z',
  },
  anonymousReader: {
    reader: {
      installId: '3f9a1c7e-2b4d-4e6f-8a1b-5c7d9e0f2a4b',
      supportCode: supportCodeOf('3f9a1c7e-2b4d-4e6f-8a1b-5c7d9e0f2a4b'),
      editionIds: ['uk'],
      firstSeenAt: '2026-10-12T07:30:00.000Z',
      lastSeenAt: '2026-11-08T18:45:00.000Z',
      visits: 14,
      events: 386,
      platform: 'ios',
      visitPage: {
        visits: [
          { beganAt: '2026-11-08T18:30:00.000Z', seconds: 900 },
          { beganAt: '2026-11-07T06:10:00.000Z', seconds: 75 },
        ],
        total: 2,
      },
      screens: [
        { screen: '/', count: 31 },
        { screen: '/secret-lab', count: 2 },
      ],
      taps: [
        { screen: '/', control: 'tab-game', count: 12 },
        { screen: '/', control: 'mystery-knob', count: 1 },
        { screen: '/mix', control: 'mix-chip-nature-weather', count: 3 },
        { screen: '/mix', control: 'mix-chip-dialects', count: 2 },
      ],
      games: [
        { mode: 'pairs', started: 5, finished: 4, won: 3 },
        { mode: 'riddles', started: 1, finished: 0, won: 0 },
      ],
      eventsByDay: [
        { day: '2026-11-08', event: 'screenViewed', count: 20 },
        { day: '2026-11-07', event: 'sessionStarted', count: 1 },
      ],
      device: {
        device: 'iPhone 15 Pro',
        osVersion: 'iOS 18.1',
        appVersion: '1.4.0',
        language: 'uk-UA',
        timeZone: 'Europe/Kyiv',
        screenSize: '393×852',
      },
      variants: [
        { feature: 'game', variant: 'b' },
        { feature: 'oldTest', variant: 'a' },
      ],
    },
    fetchedAt: '2026-11-08T19:00:00.000Z',
  },
  signInCounts: {
    codesSent: daysTo8Nov([0, 1, 0, 3, 0, 0, 2]),
    refusals: [
      { limit: 'codeRequestsPerIp', perDay: daysTo8Nov([0, 0, 0, 0, 0, 0, 1]) },
      { limit: 'codesPerEmail', perDay: daysTo8Nov([0, 0, 0, 2, 0, 0, 0]) },
      { limit: 'codesPerEmailPerDay', perDay: daysTo8Nov([0, 0, 0, 0, 0, 0, 0]) },
      { limit: 'codeChecksPerIp', perDay: daysTo8Nov([0, 0, 0, 0, 0, 0, 0]) },
      { limit: 'codeChecksPerEmailPerDay', perDay: daysTo8Nov([0, 0, 0, 0, 0, 0, 0]) },
      { limit: 'googleSignInsPerIp', perDay: daysTo8Nov([0, 0, 0, 0, 0, 0, 0]) },
      { limit: 'appleSignInsPerIp', perDay: daysTo8Nov([0, 0, 0, 0, 0, 0, 0]) },
    ],
    counterRefusals: { searchNotFoundPerIp: daysTo8Nov([0, 0, 1, 0, 0, 2, 0]) },
  },
  getAccount: {
    account: ACCOUNT,
  },
  deleteAccount: { deleted: true },
  status: { on: true },
  switches: SWITCHES,
  setRules: SWITCHES,
  setMinimum: SWITCHES,
  kill: { editionIds: ['uk'] },
  editions: { editions: [{ id: 'uk', displayName: 'Рідкісні слова' }] },
  analyticsOverview: {
    activeByDay: [
      { key: '2026-11-06', count: 120 },
      { key: '2026-11-07', count: 135 },
    ],
    visitsByDay: [
      { key: '2026-11-06', count: 310 },
      { key: '2026-11-07', count: 342 },
    ],
    medianVisitSeconds: 245,
    minutesByDay: [
      { key: '2026-11-06', count: 540 },
      { key: '2026-11-07', count: 610 },
    ],
    minutesPerReader: 4.3,
    retention: [
      { week: '2026-10-26', readers: 20, day1: 50, day7: 25, day30: 0 },
      { week: '2026-11-02', readers: 8, day1: 38, day7: null, day30: null },
    ],
    entriesPerVisit: 5.8,
    entriesPerVisitByDay: [
      { key: '2026-11-06', average: 5.5 },
      { key: '2026-11-07', average: 6.1 },
    ],
    openings: [
      { key: 'icon', count: 120 },
      { key: 'notification', count: 50 },
      { key: 'widget', count: 20 },
      { key: 'collectionLink', count: 10 },
    ],
    fetchedAt: ANALYTICS_FETCHED_AT,
  },
  analyticsAudience: {
    devices: [
      { key: 'iPhone 15', count: 80 },
      { key: 'iPhone 13', count: 55 },
    ],
    appVersions: [{ key: '1.0.0', count: 135 }],
    languages: [
      { key: 'uk-UA', count: 120 },
      { key: 'uk-PL', count: 5 },
      { key: 'en-US', count: 15 },
    ],
    timeZones: [
      { key: 'Europe/Kyiv', count: 110 },
      { key: 'Europe/Warsaw', count: 25 },
    ],
    countries: [
      { key: 'Україна', count: 110 },
      { key: 'Польща', count: 25 },
    ],
    osVersions: [
      { key: 'iOS 18.1', count: 90 },
      { key: 'iOS 17.6', count: 45 },
    ],
    screenSizes: [
      { key: '393×852', count: 80 },
      { key: '390×844', count: 55 },
    ],
    signIns: [
      { key: 'signInCode', count: 30 },
      { key: 'apple', count: 12 },
    ],
    notificationPermission: { allowed: 75, answered: 100 },
    notificationsOpened: [
      { key: 'word', count: 210 },
      { key: 'evening', count: 40 },
    ],
    fetchedAt: ANALYTICS_FETCHED_AT,
  },
  analyticsGames: {
    games: [
      {
        mode: 'pairs',
        started: 40,
        finished: 32,
        unfinished: 8,
        wonPercent: 75,
        medianSeconds: 96,
        totalSeconds: 3380,
        abandonedSeconds: 250,
      },
      {
        mode: 'stress',
        started: 12,
        finished: 0,
        unfinished: 12,
        wonPercent: null,
        medianSeconds: null,
        totalSeconds: 410,
        abandonedSeconds: 410,
      },
    ],
    fetchedAt: ANALYTICS_FETCHED_AT,
  },
  analyticsHabits: {
    dailyGoalsChosen: [
      { key: 'none', count: 14 },
      { key: '10', count: 62 },
      { key: '25', count: 31 },
      { key: '50', count: 9 },
    ],
    dailyGoalsMetByDay: [
      { key: '2026-11-06', count: 48 },
      { key: '2026-11-07', count: 53 },
    ],
    streaksBrokenByDay: [
      { key: '2026-11-06', count: 6 },
      { key: '2026-11-07', count: 4 },
    ],
    freezesUsedByDay: [],
    breaksStartedByDay: [],
    levelsReached: [
      { key: '1', count: 40 },
      { key: '2', count: 22 },
      { key: '5', count: 3 },
    ],
    badgesEarned: [
      { key: 'streak-3', count: 18 },
      { key: 'first-win-words', count: 11 },
    ],
    dailyCrosswordsByDay: [
      { key: '2026-11-06', count: 21 },
      { key: '2026-11-07', count: 25 },
    ],
    dailyCrosswordTime: { solves: 24, medianSeconds: 152, lowerSeconds: 92, upperSeconds: 240 },
    reviewAnswers: [
      { key: 'known', count: 230 },
      { key: 'unknown', count: 70 },
    ],
    quickQuestions: { answered: 180, rightPercent: 72 },
    moodsChosen: [
      { key: 'curious', count: 44 },
      { key: 'calm', count: 30 },
    ],
    moodsUnpickedByDay: [],
    moodsSkippedByDay: [],
    fetchedAt: ANALYTICS_FETCHED_AT,
  },
  analyticsSnapshots: {
    streak: [
      { key: '0', count: 4 },
      { key: '1', count: 10 },
      { key: '3', count: 6 },
      { key: '7', count: 3 },
      { key: '14', count: 2 },
      { key: '30', count: 1 },
      { key: '100', count: 0 },
    ],
    favorites: [
      { key: '0', count: 0 },
      { key: '1', count: 12 },
      { key: '10', count: 7 },
      { key: '50', count: 2 },
      { key: '100', count: 1 },
    ],
    collections: [
      { key: '0', count: 9 },
      { key: '1', count: 5 },
      { key: '2', count: 3 },
      { key: '5', count: 2 },
      { key: '10', count: 1 },
    ],
    known: [
      { key: '0', count: 0 },
      { key: '1', count: 14 },
      { key: '50', count: 6 },
      { key: '200', count: 2 },
      { key: '500', count: 0 },
    ],
    fetchedAt: ANALYTICS_FETCHED_AT,
  },
  analyticsScreens: {
    screens: [
      { key: '/feed', count: 820 },
      { key: '/game', count: 260 },
      { key: '/settings/profile', count: 140 },
      { key: '/old-screen', count: 3 },
    ],
    features: [
      { key: 'dailyGoal', count: 90 },
      { key: 'badges', count: 45 },
      { key: 'oldFeature', count: 2 },
    ],
    taps: [
      {
        screen: '/',
        count: 120,
        controls: [
          { key: 'dashboard-category-nature-weather', count: 70 },
          { key: 'tab-game', count: 50 },
        ],
      },
      { screen: '/game', count: 30, controls: [{ key: 'game-mode-pairs', count: 30 }] },
    ],
    fetchedAt: ANALYTICS_FETCHED_AT,
  },
  variantResults: {
    variants: [
      { key: 'a', count: 61 },
      { key: 'b', count: 59 },
    ],
    fetchedAt: ANALYTICS_FETCHED_AT,
  },
  readerCounts: {
    registered: 312,
    unregisteredAtLeast: 845,
    activeByPlatform: { ios: 1021, android: 136 },
    statisticsOff: 27,
    syncing: 198,
  },
  landingVisits: {
    state: 'ready',
    visits: 50,
    pageViews: 150,
    visitsByDay: [
      { key: '2026-11-06', count: 12 },
      { key: '2026-11-07', count: 9 },
    ],
    pages: [
      { key: '/', count: 120 },
      { key: '/privacy', count: 30 },
    ],
    referrers: [
      { key: 'www.google.com', count: 30 },
      { key: '', count: 20 },
    ],
    countries: [{ key: 'UA', count: 50 }],
    fetchedAt: ANALYTICS_FETCHED_AT,
  },
  analyticsContent: {
    known: 1200,
    unknown: 340,
    saved: 95,
    top: {
      unknown: [
        { entryId: 'w_obruchyk', lemma: 'обручик', count: 41 },
        { entryId: 'w_zhmut', lemma: 'жмут', count: 17 },
      ],
      known: [{ entryId: 'w_vesna', lemma: 'весна', count: 300 }],
      saved: [],
    },
    entries: {
      seen: [
        { entryId: 'w_obruchyk', label: 'обручик', count: 120 },
        { entryId: 'i_bytybaidyky', label: 'бити байдики', count: 80 },
      ],
      listened: [{ entryId: 'w_obruchyk', label: 'обручик', count: 12 }],
      shared: [],
    },
    hardest: [
      { entryId: 'w_zhmut', lemma: 'жмут', right: 2, wrong: 8, rightPercent: 20 },
      { entryId: 'w_obruchyk', lemma: 'обручик', right: 30, wrong: 10, rightPercent: 75 },
    ],
    countedFrom: '2026-11-01',
  },
  analyticsSearchNotFound: {
    words: [
      { word: 'жмуток', count: 14 },
      { word: 'обручик', count: 3 },
    ],
  },
  analyticsFavoritesAdds: {
    weeks: [
      { week: '2026-11-02', words: [{ entryId: 'w_obruchyk', lemma: 'обручик', adds: 4 }] },
      {
        week: '2026-10-26',
        words: [
          { entryId: 'w_zhmut', lemma: 'жмут', adds: 5 },
          { entryId: 'w_vesna', lemma: 'весна', adds: 2 },
        ],
      },
    ],
  },
  collectionLinks: {
    links: [
      { name: 'Море', entries: 1, createdAt: '2026-11-03T10:00:00.000Z' },
      { name: 'Осінь', entries: 3, createdAt: '2026-11-01T10:00:00.000Z' },
    ],
    total: 51,
  },
  analyticsPickChoices: {
    modes: [
      { mode: 'guess-word', rounds: 1840, rightPercent: 71 },
      { mode: 'correction', rounds: 960, rightPercent: 64 },
      { mode: 'origin', rounds: 310, rightPercent: 58 },
    ],
    likelyRight: [
      {
        editionId: 'uk',
        mode: 'correction',
        entryId: 'c_0ci49m',
        entryKind: 'correction',
        entryLabel: 'черго́вий',
        option: 'own-2',
        optionText: 'позачерговий у будь-якому разі',
        rounds: 34,
        shows: 34,
        picks: 17,
        rightPicks: 12,
      },
    ],
    notWorking: [
      {
        editionId: 'uk',
        mode: 'guess-word',
        entryId: 'w_00g2ap',
        entryKind: 'word',
        entryLabel: 'кракелюр',
        option: 'w_009orq',
        optionText: 'обруч',
        rounds: 140,
        shows: 120,
        picks: 2,
        rightPicks: 101,
      },
      {
        editionId: 'uk',
        mode: 'origin',
        entryId: 'w_gone00',
        entryKind: null,
        entryLabel: null,
        option: 'trk',
        optionText: null,
        rounds: 64,
        shows: 64,
        picks: 1,
        rightPicks: 50,
      },
    ],
    fetchedAt: '2026-12-11T09:00:00.000Z',
  },
  analyticsOnboardingChoices: {
    funnel: {
      steps: [
        { step: 'welcome', readers: 100, lostPercent: 20 },
        { step: 'statisticsConsent', readers: 80, lostPercent: 25 },
        { step: 'level', readers: 60, lostPercent: 17 },
        { step: 'rarityTest', readers: 20, lostPercent: null },
        { step: 'why', readers: 50, lostPercent: 20 },
        { step: 'newStep', readers: 5, lostPercent: null },
      ],
      finished: 40,
      skippedPercent: 10,
    },
    settings: [
      {
        setting: 'theme',
        values: [
          { key: 'dark', count: 7 },
          { key: 'system', count: 2 },
        ],
      },
      { setting: 'textSize', values: [{ key: 'larger', count: 3 }] },
      {
        setting: 'narratorVoice',
        values: [
          { key: 'taras', count: 3 },
          { key: 'marta', count: 1 },
          { key: 'oksana', count: 1 },
        ],
      },
      { setting: 'noCounters', values: [{ key: 'true', count: 4 }] },
      { setting: 'selfCheck', values: [{ key: 'false', count: 1 }] },
      { setting: 'vibration', values: [] },
      {
        setting: 'sounds',
        values: [
          { key: 'false', count: 2 },
          { key: 'loud', count: 1 },
        ],
      },
    ],
    nps: {
      scores: [0, 0, 0, 2, 0, 0, 0, 2, 0, 1, 5].map((count, score) => ({
        key: String(score),
        count,
      })),
      answers: 10,
      score: 40,
    },
    notificationHours: [
      { hour: 7, word: 6, reminder: 1 },
      { hour: 21, word: 0, reminder: 2 },
    ],
    fetchedAt: ANALYTICS_FETCHED_AT,
  },
  analyticsContentUse: {
    marksByRarity: [
      { key: '1', known: 90, unknown: 10, knownPercent: 90 },
      { key: '4', known: 10, unknown: 30, knownPercent: 25 },
      { key: '', known: 3, unknown: 0, knownPercent: 100 },
    ],
    marksByCategory: [{ key: 'Емоції та характер', known: 40, unknown: 40, knownPercent: 50 }],
    marksByEntryKind: [
      { key: 'word', known: 100, unknown: 40, knownPercent: 71 },
      { key: 'idiom', known: 3, unknown: 0, knownPercent: 100 },
    ],
    pronunciations: [
      { key: 'word', count: 30 },
      { key: 'idiom', count: 2 },
    ],
    pronunciationsByNarratorVoice: [
      { key: 'Тарас', count: 12 },
      { key: 'Соломія', count: 3 },
    ],
    historyOpens: [{ key: 'word', count: 5 }],
    favoritesAdded: [{ key: 'word', count: 7 }],
    favoritesRemoved: [{ key: 'word', count: 1 }],
    shares: [
      { key: 'entry', count: 6 },
      { key: 'streak', count: 1 },
    ],
    searchesWithoutResult: [
      { key: '3', count: 8 },
      { key: '12', count: 1 },
    ],
    fetchedAt: ANALYTICS_FETCHED_AT,
  },
  analyticsOnboarding: {
    answers: [
      { question: 'dailyGoal', answer: '10', count: 6 },
      { question: 'dailyGoal', answer: 'none', count: 2 },
      { question: 'level', answer: 'dont-know', count: 4 },
      { question: 'level', answer: 'expert', count: 1 },
      { question: 'level', answer: 'good', count: 12 },
      { question: 'notificationTime', answer: 'morning', count: 3 },
      { question: 'notificationTime', answer: 'none', count: 1 },
      { question: 'source', answer: 'friends', count: 1 },
      { question: 'source', answer: 'tiktok', count: 3 },
      { question: 'who', answer: 'student', count: 2 },
      { question: 'why', answer: 'play', count: 5 },
    ],
    countedFrom: '2026-11-01',
  },
  editionCard: {
    id: 'uk',
    displayName: 'Рідкісні слова',
    locale: 'uk',
    categories: [
      {
        id: 'nature-weather',
        displayName: 'Природа і погода',
        description: 'Слова неба й землі.',
        tone: 'loud',
      },
    ],
    correctionCategories: [],
    levels: {
      first: 100,
      growth: 0.1,
      growingUntil: 10,
      later: 200,
      names: ['Новачок', 'Знавець'],
    },
    questionnaire: {
      level: [
        { id: 'good', label: 'Добре', rarityCeiling: 4 },
        { id: 'dont-know', label: 'Не знаю', rarityTest: true },
      ],
      why: [{ id: 'play', label: 'Грати зі словами', kindWeights: { idiom: 'more' } }],
      source: [
        { id: 'tiktok', label: 'TikTok' },
        { id: 'friends', label: 'Від друзів' },
        { id: 'app-store', label: 'З App Store' },
      ],
      selfRating: [{ id: 'few', label: 'Знаю мало рідкісних слів', offerRarityTest: false }],
    },
    onboardingNotificationTimes: { morning: '09:00', midday: '13:00', evening: '20:30' },
    badges: [{ id: 'streak-7', name: 'Тиждень поспіль' }],
    moods: [
      { id: 'calm', name: 'Спокійно' },
      { id: 'joyful', name: 'Радісно' },
      { id: 'sad', name: 'Сумно' },
    ],
    stressVowels: ['а', 'е', 'є', 'и', 'і', 'ї', 'о', 'у', 'ю', 'я'],
    gameModes: [
      { id: 'pairs', name: 'Пари' },
      { id: 'stress', name: 'Наголос' },
    ],
    narratorVoices: [
      { id: 'oksana', name: 'Оксана' },
      { id: 'taras', name: 'Тарас' },
    ],
  },
  content: {
    openBatch: { batchId: BATCH_ID },
    create: WRITTEN,
    edit: WRITTEN,
    retire: WRITTEN,
    flag: { id: 'w_a1', batchId: BATCH_ID },
    record: { fields: WORD_FIELDS, recordVersion: 1, retired: false, needsNewRecording: false },
    uploadIllustration: {
      contentVersion: 2,
      illustration: {
        hash: 'b'.repeat(64),
        url: `https://media.slovo.test/illustrations/w_a1.${'b'.repeat(64)}.png`,
      },
    },
    records: {
      records: [
        {
          id: 'w_a1',
          kind: 'word',
          label: 'обруч',
          categoryId: 'objects',
          retired: false,
          recordVersion: 1,
          recordings: { live: 1, of: 4, allVoices: false },
        },
      ],
      total: 1,
    },
    addOtherVoices: { id: 'w_a1' },
    unchecked: { total: 1, record: { id: 'w_a1', fields: WORD_FIELDS, recordVersion: 1 } },
    check: { id: 'w_a1', recordVersion: 1 },
    checkAll: { checked: 1 },
    report: {
      contentVersion: 1,
      report: {
        words: 0,
        retiredWords: 0,
        wordsPerCategory: [],
        rarity: [],
        coverage: { examples: 0, synonyms: 0, etymology: 0, stress: 0, region: 0 },
        corrections: 0,
        retiredCorrections: 0,
        correctionsPerType: [],
        correctionsPerCategory: [],
        idioms: 0,
        retiredIdioms: 0,
        idiomsPerType: [],
        media: { withoutRecording: [], awaitingRecording: 0, withoutIllustration: 0 },
      },
      targets: {},
      missed: [],
      quoteCheck: { unverified: 0, failed: 0 },
    },
  },
  contentQueue: {
    batches: {
      batches: [QUEUE_BATCH],
    },
    batchRecords: {
      revision: QUEUE_BATCH.revision,
      records: [
        {
          kind: 'word',
          id: 'w_a1',
          label: 'обручик',
          line: 'Невеликий обруч.',
          fields: {
            ...WORD_FIELDS,
            lemma: 'обручик',
            primaryDefinition: 'Невеликий обруч.',
          },
          outcome: 'held',
          revision: 'draft-1',
          change: 'added',
          before: null,
        },
        {
          kind: 'idiom',
          id: 'i_b2',
          label: 'бити байдики',
          line: 'Ледарювати.',
          fields: {
            expression: 'бити байдики',
            idiomType: 'idiom',
            primaryDefinition: 'Ледарювати.',
            examples: [],
            rarity: 2,
          },
          outcome: 'held',
          revision: 'draft-2',
          change: 'changed',
          before: {
            expression: 'бити байдики',
            idiomType: 'idiom',
            primaryDefinition: 'Байдикувати.',
            examples: [],
            rarity: 2,
          },
        },
        {
          kind: 'word',
          id: 'w_c3',
          label: 'кшталт',
          line: 'Форма, вигляд.',
          fields: { ...WORD_FIELDS, lemma: 'кшталт', retired: true },
          outcome: 'held',
          revision: 'draft-3',
          change: 'retired',
          before: { ...WORD_FIELDS, lemma: 'кшталт' },
        },
      ],
    },
    publishBatch: { contentVersion: 3, published: ['w_a1'], skipped: ['i_b2'], returned: ['w_c3'] },
    rejectBatch: { returned: ['w_a1', 'i_b2', 'w_c3'] },
    withdrawDrafts: { returned: ['w_c3'], closed: false },
    editDraft: { id: 'w_a1', revision: 'draft-1-edited' },
    flags: {
      flags: [
        {
          id: 7,
          editionId: 'uk',
          kind: 'word',
          recordId: 'w_a1',
          author: 'claude-content',
          explanation: 'Цитату не знайдено в джерелі.',
          at: '2026-11-08T08:05:00.000Z',
        },
      ],
    },
    resolveFlag: { resolved: true },
    reports: {
      reports: [QUEUE_REPORT],
    },
    resolveReport: { resolved: true },
  },
  development: {
    github: {
      state: 'ok',
      fetchedAt: '2026-11-08T09:30:00.000Z',
      stale: false,
      pullRequests: [
        {
          number: 1750,
          title: 'feat(admin): Розробка',
          author: 'anton',
          url: 'https://github.com/ToxaNn1/slovo/pull/1750',
          draft: false,
          updatedAt: '2026-11-08T09:00:00.000Z',
        },
      ],
      mainCi: { state: 'pending', url: 'https://github.com/ToxaNn1/slovo/actions/runs/20' },
      recentCi: RECENT_CI,
      milestones: [
        { title: '0.9 Beta', open: 4, closed: 12, dueOn: '2026-12-01T00:00:00Z' },
        { title: '1.0 Release', open: 30, closed: 0, dueOn: null },
      ],
      releases: [
        {
          tag: 'v0.8.0',
          name: '0.8',
          publishedAt: '2026-10-20T10:00:00.000Z',
          url: 'https://github.com/ToxaNn1/slovo/releases/tag/v0.8.0',
        },
      ],
    },
    eas: {
      state: 'ok',
      fetchedAt: '2026-11-08T09:30:00.000Z',
      stale: false,
      builds: [
        {
          id: 'build-1',
          platform: 'ios',
          profile: 'production',
          status: 'finished',
          appVersion: '0.8.0',
          buildNumber: '42',
          createdAt: '2026-11-07T18:00:00.000Z',
          url: 'https://expo.dev/accounts/anton_de/projects/slovo/builds/build-1',
        },
      ],
      buildsPerDay: [
        { date: '2026-11-25', count: 1 },
        { date: '2026-11-26', count: 0 },
        { date: '2026-11-27', count: 3 },
        { date: '2026-11-28', count: 4 },
        { date: '2026-11-29', count: 0 },
        { date: '2026-11-30', count: 0 },
      ],
    },
  },
  ownerChecks: {
    checks: [
      { ...OPEN_CHECK, id: 1, version: '0.9', text: 'Пошук знаходить слово.' },
      {
        ...OPEN_CHECK,
        id: 2,
        version: '0.9',
        text: 'Пейвол зʼявляється один раз.',
        ticked: { at: '2026-11-07T10:00:00.000Z', by: 'owner@example.com' },
      },
      { ...OPEN_CHECK, id: 3, version: '1.0', text: 'Вхід через Apple.' },
    ],
    open: { '0.9': 1, '1.0': 1 },
  },
  tickOwnerCheck: {
    check: { ...OPEN_CHECK, ticked: { at: '2026-11-08T10:00:00.000Z', by: 'owner@example.com' } },
  },
  addOwnerCheck: { check: OPEN_CHECK },
  quality: {
    capped: false,
    from: '2026-11-01T10:00:00.000Z',
    to: FETCHED_AT,
    kpis: {
      crashFree: {
        state: 'ok',
        value: 99.6,
        yesterday: 99.4,
        atLeast: false,
        fetchedAt: FETCHED_AT,
        stale: false,
      },
      crashFreeUsers: {
        state: 'ok',
        value: 99.8,
        yesterday: 99.7,
        atLeast: false,
        fetchedAt: FETCHED_AT,
        stale: false,
      },
      crashes: {
        state: 'ok',
        value: 3,
        yesterday: 5,
        atLeast: false,
        fetchedAt: FETCHED_AT,
        stale: false,
      },
      errors: {
        state: 'ok',
        value: 42,
        yesterday: 40,
        atLeast: false,
        fetchedAt: FETCHED_AT,
        stale: false,
      },
      newIssues: {
        state: 'ok',
        value: 0,
        yesterday: 2,
        atLeast: false,
        fetchedAt: FETCHED_AT,
        stale: false,
      },
      backendP95: {
        state: 'ok',
        value: null,
        yesterday: null,
        atLeast: false,
        fetchedAt: FETCHED_AT,
        stale: false,
      },
      appStart: {
        state: 'ok',
        value: null,
        yesterday: null,
        atLeast: false,
        fetchedAt: FETCHED_AT,
        stale: false,
      },
    },
  },
  ciHistory: {
    runs: [
      {
        runId: 101,
        at: '2026-11-07T09:00:00.000Z',
        sha: 'a63299a',
        tests: 812,
        failedTests: ['sync › retries a lost write'],
        flakyTests: ['sync › retries a lost write'],
        coverage: [{ package: 'core', lines: 91.2, branches: 84 }],
        jobs: [{ name: 'test', seconds: 240 }],
      },
      {
        runId: 102,
        at: '2026-11-08T09:00:00.000Z',
        sha: 'c6f01b8',
        tests: 815,
        failedTests: [],
        flakyTests: [],
        coverage: [
          { package: 'core', lines: 92.5, branches: 85.1 },
          { package: 'backend', lines: 78, branches: 70.4 },
        ],
        jobs: [
          {
            name: 'test',
            seconds: 250,
            span: {
              startedAt: '2026-11-08T08:50:00.000Z',
              completedAt: '2026-11-08T08:54:10.000Z',
            },
          },
          {
            name: 'lint',
            seconds: 60,
            span: {
              startedAt: '2026-11-08T08:50:05.000Z',
              completedAt: '2026-11-08T08:51:05.000Z',
            },
          },
        ],
      },
    ],
    coverage: [
      { package: 'backend', lines: 78, branches: 70.4, at: '2026-11-08T09:00:00.000Z' },
      { package: 'core', lines: 92.5, branches: 85.1, at: '2026-11-08T09:00:00.000Z' },
      { package: 'ui', lines: 88, branches: 80, at: '2026-11-02T09:00:00.000Z' },
    ],
  },
  pushCiRun: { kept: true },
  alertThresholds: {
    // The crash-free threshold changed; the rest at the defaults of Round 14, 5A.
    thresholds: [
      { key: 'crashFree', value: 99, default: 99.5 },
      { key: 'issueEvents', value: 10, default: 10 },
      { key: 'apiErrors', value: 2, default: 2 },
      { key: 'batchRecords', value: 200, default: 200 },
      { key: 'activityDrop', value: 50, default: 50 },
    ],
  },
  setAlertThreshold: { threshold: { key: 'crashFree', value: 99.5, default: 99.5 } },
  // Студія Рупора: the server render off after 3 failures in a row, two devices signed in.
  studio: {
    studio: { serverRender: false, failuresInRow: 3, signedInDevices: 2, monthlyUsd: 30 },
  },
  studioAction: {
    studio: { serverRender: true, failuresInRow: 0, signedInDevices: 2, monthlyUsd: 30 },
  },
  setStudioMonthlyLimit: {
    studio: { serverRender: false, failuresInRow: 3, signedInDevices: 2, monthlyUsd: 40 },
  },
  latestAlerts: {
    alerts: [
      {
        id: 2,
        at: '2026-11-08T11:45:00.000Z',
        kind: 'crash-free',
        text: '📉 Сесій без падінь за 24 год: 99,4 % (поріг 99,5 %).',
        sentAt: null,
      },
      {
        id: 1,
        at: '2026-11-08T10:15:00.000Z',
        kind: 'kill-switch',
        text: '⛔ Kill switch: «game» вимкнено в uk.',
        sentAt: '2026-11-08T10:15:05.000Z',
      },
    ],
  },
  feedback: {
    list: {
      feedback: [
        {
          id: '5b1d2f3a-7c4e-4a6b-9d8e-1f2a3b4c5d6e',
          editionId: 'uk',
          kind: 'idea',
          text: 'Додайте, будь ласка, темну тему для віджета на заблокованому екрані.',
          replyEmail: 'reader@example.com',
          appVersion: '1.0.1',
          deviceModel: 'iPhone 15 Pro Max',
          supportCode: supportCodeOf('3f9a1c7e-2b4d-4e6f-8a1b-5c7d9e0f2a4b'),
          receivedAt: '2026-11-08T17:20:00.000Z',
          readAt: null,
        },
        {
          id: '6c2e3a4b-8d5f-4b7c-8e9f-2a3b4c5d6e7f',
          editionId: 'uk',
          kind: 'bug',
          text: 'Сповіщення приходить на годину пізніше.',
          replyEmail: null,
          appVersion: '1.0.0',
          deviceModel: '',
          supportCode: '7F3K-92QD',
          receivedAt: '2026-11-07T09:05:00.000Z',
          readAt: '2026-11-07T10:00:00.000Z',
        },
      ],
      total: 2,
      unread: 1,
    },
    markRead: { readAt: '2026-11-08T19:00:00.000Z' },
  },
  services: {
    entries: { vault: 'on', entries: SERVICE_ENTRIES },
    addEntry: { entry: SERVICE_ENTRIES[0] },
    editEntry: { entry: SERVICE_ENTRIES[0] },
    deleteEntry: { deleted: true },
    unlockVault: { openUntil: '2026-01-01T00:15:00.000Z' },
    revealEntry: { value: 'fake-value' },
    copyEntry: { value: 'fake-value' },
    list: { services: SERVICES, costs: SERVICE_COSTS },
    add: { service: ADDED_SERVICE },
    editMoney: { service: ADDED_SERVICE, changed: [] },
    usage: { usage: SERVICE_USAGE },
    refreshUsage: { usage: SENTRY_USAGE },
    usdRate: { rate: USD_RATE },
  },
};
