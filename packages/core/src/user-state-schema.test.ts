import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { checkUserStateRecords, heightOf, syncMarkOf, userStateRecords } from './user-state-schema';
import {
  declareRecord,
  declareRecords,
  type UserStateRecord,
  type UserStateRecords,
} from './user-state/user-state-record';
import { createMemoryUserStatePort, openUserState } from './user-state/user-state';

const { activeDays, notificationTimes, notificationSound, notificationPlan, onboardingFinished } =
  userStateRecords;

// Spec #166, "User-state records": each 0.4 record, by its key and the value it keeps.
describe('the 0.4 user-state records', () => {
  it('keeps each record under the key the spec names', () => {
    expect(activeDays.prefix).toBe('activeDays.');
    expect(activeDays.record('2026-10-14').key).toBe('activeDays.2026-10-14');
    expect(notificationTimes.key).toBe('notifications.times');
    expect(notificationSound.key).toBe('notifications.sound');
    expect(notificationPlan.prefix).toBe('notifications.plan.');
    expect(notificationPlan.record('2026-10-14T09:00').key).toBe(
      'notifications.plan.2026-10-14T09:00',
    );
    expect(onboardingFinished.key).toBe('onboarding.finished');
  });

  it('marks the notification times, the sound, the plan and the onboarding finished as staying on the device', () => {
    expect(notificationTimes.sync).toBe('device-only');
    expect(notificationSound.sync).toBe('device-only');
    expect(notificationPlan.sync).toBe('device-only');
    expect(onboardingFinished.sync).toBe('device-only');
  });

  it('marks Active Days as syncing later as a union', () => {
    expect(activeDays.sync).toBe('union');
  });

  it('reads every record as absent before anything is written, with no migration', async () => {
    const userState = await openUserState({ port: createMemoryUserStatePort() });

    expect(await userState.read(notificationTimes)).toBeUndefined();
    expect(await userState.read(notificationSound)).toBeUndefined();
    expect(await userState.read(onboardingFinished)).toBeUndefined();
    expect(await userState.list(activeDays)).toEqual(new Map());
    expect(await userState.list(notificationPlan)).toEqual(new Map());
  });

  it('stores an empty list of times as an empty list, not as an absent record', async () => {
    const records = new Map<string, string>();
    const userState = await openUserState({ port: createMemoryUserStatePort(records) });

    await userState.write(notificationTimes.change([]));

    expect(records.get('notifications.times')).toBe('[]');
    expect(await userState.read(notificationTimes)).toEqual([]);
  });

  it('reads a record that holds no value of its schema as absent', () => {
    expect(notificationTimes.decode('["9:00"]')).toBeUndefined();
    expect(notificationTimes.decode('["09:00","09:00"]')).toBeUndefined();
    expect(
      notificationTimes.decode(
        JSON.stringify(Array.from({ length: 11 }, (_, hour) => `${String(hour + 10)}:00`)),
      ),
    ).toBeUndefined();
    expect(notificationSound.decode('"off"')).toBeUndefined();
    expect(activeDays.record('2026-10-14').decode('false')).toBeUndefined();
    expect(onboardingFinished.decode('"yesterday"')).toBeUndefined();
    expect(notificationPlan.record('2026-10-14T09:00').decode('7')).toBeUndefined();
  });

  it('reads the closed Feed Notices of a day only when each is a Feed Notice', () => {
    const { feedNoticesClosed } = userStateRecords;
    expect(
      feedNoticesClosed.decode('{"date":"2026-10-31","notices":["weeklyRecap","enoughForToday"]}'),
    ).toEqual({ date: '2026-10-31', notices: ['weeklyRecap', 'enoughForToday'] });
    expect(
      feedNoticesClosed.decode('{"date":"2026-10-31","notices":["weeklyRecap","banner"]}'),
    ).toBeUndefined();
  });

  it('reads a record whose local date is not `YYYY-MM-DD` as absent', () => {
    const { xpLog, notificationAsk, streakBrokenReported, firstWeekFrom, laterQuestions } =
      userStateRecords;
    const xp = (date: string) =>
      JSON.stringify({ kind: 'freeze', date, at: '2026-10-30T08:15:00.000Z' });
    expect(xpLog.record('x-1').decode(xp('2025-1-5'))).toBeUndefined();
    expect(xpLog.record('x-1').decode(xp('2025-01-05'))).toEqual({
      kind: 'freeze',
      date: '2025-01-05',
      at: '2026-10-30T08:15:00.000Z',
    });
    expect(notificationAsk.decode('{"step":"reask","date":""}')).toBeUndefined();
    expect(notificationAsk.decode('{"step":"reask","date":"2026-10-29"}')).toEqual({
      step: 'reask',
      date: '2026-10-29',
    });
    expect(streakBrokenReported.decode('"yesterday"')).toBeUndefined();
    expect(firstWeekFrom.decode('"2026-13-01"')).toBeUndefined();
    expect(firstWeekFrom.decode('"2026-10-24"')).toBe('2026-10-24');
    expect(laterQuestions.decode('{"asked":[],"date":"30.10.2026"}')).toBeUndefined();
    expect(laterQuestions.decode('{"asked":[],"date":"2026-10-30"}')).toEqual({
      asked: [],
      date: '2026-10-30',
    });
  });
});

// Spec #772, "Best result per mode": one Best result per Game Mode.
describe('the 0.8.12 Best result records', () => {
  const { gameBest } = userStateRecords;

  it("keeps each mode's Best result under `game.bestRight.` and its mode id, marked to keep the higher of two values in sync", () => {
    expect(gameBest.record('guess-word').key).toBe('game.bestRight.guess-word');
    expect(gameBest.record('survival').key).toBe('game.bestRight.survival');
    expect(gameBest.sync).toBe('highest');
  });

  it('reads as absent before anything is written', async () => {
    const userState = await openUserState({ port: createMemoryUserStatePort() });

    expect(await userState.read(gameBest.record('guess-word'))).toBeUndefined();
  });

  it('holds any whole number from 0, since a mode with no Round limit has no upper bound, and reads anything else as absent', () => {
    const survival = gameBest.record('survival');
    expect(survival.decode('0')).toBe(0);
    expect(survival.decode('15')).toBe(15);
    expect(survival.decode('230')).toBe(230);
    for (const text of ['-1', '7.5', '"7"', 'null']) {
      expect(survival.decode(text)).toBeUndefined();
    }
  });
});

// Spec #378, "Which records sync": each record's mark, read from the schema by key.
describe('the 0.8 sync marks', () => {
  it('keeps on the device the schema version, the Feed place, the swipe hint, the Word of the Day, vibration, and the 0.4 and 0.7 records that stayed', () => {
    for (const key of [
      'schema.version',
      'feed.position',
      'feed.swipeHintShown',
      'feed.gesturesHintShown',
      'feed.wordChipsOpened',
      'game.hubChoice',
      'game.rulesSeen.timed',
      'feed.wordOfTheDay',
      'settings.vibration',
      'settings.reduceMotion',
      'notifications.times',
      'notifications.sound',
      'notifications.kept',
      'notifications.plan.2026-10-18T09:00',
      'onboarding.finished',
      'onboarding.stepViewed',
      'firstWeek.from',
      'statisticsConsent.due',
      'contentUpdate.checkedAt',
      'edition.switches',
      'edition.installId',
      'feed.noticesClosed',
      'search.recentQueries',
      'notifications.titles',
      'game.widgetHintOffered',
      'reports.queue',
      'widget.pinned',
    ]) {
      expect(syncMarkOf(key), key).toBe('device-only');
    }
  });

  it('syncs the reader’s settings and words by last write wins', () => {
    for (const key of [
      'settings.theme',
      'settings.fontSize',
      'favorites.w_1',
      'collections.k_1',
      'collectionEntries.k_1.w_1',
      'history.w_1',
      'hidden.w_1',
      'mix.categories.nature',
      'mix.correctionCategories.work',
      'mix.subcategories.people.idlers',
      'mix.corrections',
      'mix.idioms',
      'mix.synonymRows',
      'mix.tips',
      'settings.rarityRange',
      'wordOfTheDayArchive.2026-10-26',
      'settings.dailyLimit',
    ]) {
      expect(syncMarkOf(key), key).toBe('last-write-wins');
    }
  });

  it('keeps every device’s Active Days, the higher Best result of each Game Mode, the further Cycle and the Seen mark of the further Cycle', () => {
    expect(syncMarkOf('activeDays.2026-10-18')).toBe('union');
    expect(syncMarkOf('feed.cycle')).toBe('highest');
    expect(syncMarkOf('feed.seen.w_1')).toBe('highest');
    expect(heightOf('feed.cycle', { id: 3, seed: 9 })).toBe(3);
    expect(heightOf('feed.seen.w_1', 2)).toBe(2);
    expect(heightOf('game.bestRight.guess-word', 12)).toBe(12);
    expect(heightOf('feed.cycle', 'no Cycle')).toBeUndefined();
    expect(heightOf('settings.theme', 3)).toBeUndefined();
    expect(syncMarkOf('game.bestRight.guess-word')).toBe('highest');
    expect(syncMarkOf('game.best.guess-word')).toBe('highest');
    expect(syncMarkOf('game.best.timed')).toBe('highest');
  });

  it('no longer knows the single best result of 0.8.11, which a migration carried to «Вгадай слово»', () => {
    expect(syncMarkOf('game.best')).toBeUndefined();
  });

  it('knows no mark for a key the schema does not declare, such as a newer app’s record', () => {
    for (const key of ['streak.frozen', 'feed.seen', 'favorites.', 'settings.theme.dark', '']) {
      expect(syncMarkOf(key), key).toBeUndefined();
    }
  });
});

describe('the registry of the user-state records', () => {
  it('refuses two domains that declare the same name, the same key, or a key under a prefix', () => {
    const theme = { theme: declareRecord('settings.theme', z.string()) };

    expect(() => {
      checkUserStateRecords([theme, { theme: declareRecord('other.theme', z.string()) }]);
    }).toThrow(/"theme"/);
    expect(() => {
      checkUserStateRecords([theme, { look: declareRecord('settings.theme', z.string()) }]);
    }).toThrow(/"theme" and "look"/);
    expect(() => {
      checkUserStateRecords([
        { seen: declareRecords('feed.seen.', z.number()) },
        { one: declareRecord('feed.seen.w-1', z.number()) },
      ]);
    }).toThrow(/"seen" and "one"/);
    expect(() => {
      checkUserStateRecords([
        { seen: declareRecords('feed.seen.', z.number()) },
        { some: declareRecords('feed.seen.w', z.number()) },
      ]);
    }).toThrow(/"seen" and "some"/);
    expect(() => {
      checkUserStateRecords([
        theme,
        { seen: declareRecords('feed.seen.', z.number()) },
        { cycle: declareRecord('feed.cycle', z.number()) },
      ]);
    }).not.toThrow();
  });
});

/**
 * A user state as the 1.0 app kept it: a record of every name the schema
 * declared in 1.0, by its name, the id of a kind of records, the key it is
 * stored under and the text stored.
 */
const storedIn1_0: readonly (readonly [
  keyof typeof userStateRecords,
  string | undefined,
  string,
  string,
])[] = [
  ['schemaVersion', undefined, 'schema.version', '10'],
  ['installed', undefined, 'app.installed', 'true'],
  ['theme', undefined, 'settings.theme', '"dark"'],
  ['fontSize', undefined, 'settings.fontSize', '"L"'],
  ['textSize', undefined, 'settings.textSize', '"larger"'],
  ['readerName', undefined, 'settings.readerName', '"Олена"'],
  ['rarityRange', undefined, 'settings.rarityRange', '{"from":2,"to":4}'],
  ['vibration', undefined, 'settings.vibration', 'false'],
  ['sounds', undefined, 'settings.sounds', 'false'],
  ['noCounters', undefined, 'settings.hideStreak', 'true'],
  ['selfCheck', undefined, 'settings.selfCheck', 'true'],
  ['seasonalDecor', undefined, 'settings.seasonalDecor', 'false'],
  ['narratorVoice', undefined, 'settings.narratorVoice', '"taras"'],
  ['colorSet', undefined, 'settings.colorSet', '"malakhit"'],
  ['wordFont', undefined, 'settings.wordFont', '"book"'],
  ['feedBackground', undefined, 'settings.feedBackground', '"zyma"'],
  ['feedMusic', undefined, 'settings.feedMusic', '"tysha"'],
  ['shareCounters', undefined, 'settings.shareCounters', 'false'],
  ['reduceMotion', undefined, 'settings.reduceMotion', 'true'],
  ['dailyLimit', undefined, 'settings.dailyLimit', '20'],
  ['swipeHintShown', undefined, 'feed.swipeHintShown', 'true'],
  ['gesturesHintShown', undefined, 'feed.gesturesHintShown', 'true'],
  ['wordChipsOpened', undefined, 'feed.wordChipsOpened', '3'],
  ['gameHubChoice', undefined, 'game.hubChoice', '"timed"'],
  ['gameRulesSeen', 'timed', 'game.rulesSeen.timed', 'true'],
  [
    'feedNoticesClosed',
    undefined,
    'feed.noticesClosed',
    '{"date":"2026-10-30","notices":["weeklyRecap"]}',
  ],
  ['levelMilestonesClosed', undefined, 'feed.levelMilestonesClosed', '[5,10]'],
  ['saveProgressOffered', undefined, 'feed.saveProgressOffered', '["2026-10-29"]'],
  [
    'communityWord',
    undefined,
    'feed.communityWord',
    '{"date":"2026-10-30","communityWord":{"entryId":"w-1","adds":12}}',
  ],
  ['recentQueries', undefined, 'search.recentQueries', '["пруг"]'],
  ['feedPosition', undefined, 'feed.position', '{"entryId":"w-2","date":"2026-10-30"}'],
  ['cycle', undefined, 'feed.cycle', '{"id":2,"seed":42}'],
  ['seen', 'w-2', 'feed.seen.w-2', '2'],
  ['wordOfTheDay', undefined, 'feed.wordOfTheDay', '{"entryId":"w-3","date":"2026-10-30"}'],
  ['wordOfTheDayArchive', '2026-10-30', 'wordOfTheDayArchive.2026-10-30', '"w-3"'],
  ['favorites', 'w-1', 'favorites.w-1', '"2026-10-30T08:15:00.000Z"'],
  ['favoritesOrder', undefined, 'favoritesOrder', '"alphabet"'],
  [
    'collections',
    'c-1',
    'collections.c-1',
    '{"name":"Осінь","createdAt":"2026-10-30T08:15:00.000Z"}',
  ],
  ['collectionEntries', 'c-1.w-1', 'collectionEntries.c-1.w-1', '"2026-10-30T08:15:00.000Z"'],
  ['history', 'w-2', 'history.w-2', '{"seenAt":"2026-10-30T08:15:00.000Z","wordOfTheDay":false}'],
  ['hiddenEntries', 'w-4', 'hidden.w-4', '"2026-10-30T08:15:00.000Z"'],
  [
    'knowledge',
    'w-1',
    'knowledge.w-1',
    '{"mark":"known","step":7,"reviewDay":"2026-11-06","learned":false,"markedAt":"2026-10-30T08:15:00.000Z"}',
  ],
  ['confirmed', 'w-1', 'confirmed.w-1', '"2026-10-30T08:15:00.000Z"'],
  ['reviewAnswered', 'w-1', 'reviewAnswered.w-1', '"2026-10-30"'],
  ['mixCategories', 'nature', 'mix.categories.nature', 'false'],
  ['mixCorrectionCategories', 'stress', 'mix.correctionCategories.stress', 'true'],
  ['mixSubcategories', 'people.idlers', 'mix.subcategories.people.idlers', 'false'],
  ['mixCorrections', undefined, 'mix.corrections', 'true'],
  ['mixIdioms', undefined, 'mix.idioms', 'false'],
  ['mixSynonymRows', undefined, 'mix.synonymRows', 'true'],
  ['mixTips', undefined, 'mix.tips', 'false'],
  ['mixKindWeights', 'idioms', 'mix.kindWeights.idioms', '"more"'],
  ['mixQuickQuestion', undefined, 'mix.quickQuestion', '10'],
  ['activeDays', '2026-10-30', 'activeDays.2026-10-30', 'true'],
  [
    'xpLog',
    'x-1',
    'xp.x-1',
    '{"kind":"xp","date":"2026-10-30","at":"2026-10-30T08:15:00.000Z","source":"game-round","amount":5,"mode":"guess-word","rarity":3}',
  ],
  [
    'xpLog',
    'x-2',
    'xp.x-2',
    '{"kind":"break","date":"2026-10-31","at":"2026-10-30T08:15:00.000Z","days":3}',
  ],
  [
    'xpDays',
    '2026-09-01-1-1x2y3z',
    'xpDay.2026-09-01-1-1x2y3z',
    '{"date":"2026-09-01","rows":{"x-0":{"t":29700000,"source":"game-round","amount":5,"mode":"guess-word","rarity":3}}}',
  ],
  ['streakBrokenReported', undefined, 'progress.streakBrokenReported', '"2026-10-20"'],
  ['streakReturnOffered', undefined, 'progress.streakReturnOffered', '"2026-10-21"'],
  ['streakShown', undefined, 'settings.streakShown', 'false'],
  ['notificationTimes', undefined, 'notifications.times', '["09:00","20:30"]'],
  ['notificationSound', undefined, 'notifications.sound', 'false'],
  ['notificationKeptTimes', undefined, 'notifications.kept', '["10:00","21:00"]'],
  // Not in 1.0 (ADR 0243): a device that has it reads it back as it was stored.
  [
    'notificationSchedule',
    undefined,
    'notifications.schedule',
    '{"count":3,"first":"09:00","last":"20:30","days":[1,2,3],"sources":["new","due"],"reminder":{"on":true,"time":"19:00"}}',
  ],
  ['notificationPlan', '2026-10-31T09:00', 'notifications.plan.2026-10-31T09:00', '"w-5"'],
  [
    'notificationTitles',
    undefined,
    'notifications.titles',
    '{"last":1,"planned":{"2026-10-31T09:00":2}}',
  ],
  ['notificationAsk', undefined, 'notifications.ask', '{"step":"reask","date":"2026-10-29"}'],
  ['onboardingFinished', undefined, 'onboarding.finished', '"2026-10-30T08:15:00.000Z"'],
  ['onboardingStepViewed', undefined, 'onboarding.stepViewed', '"welcome"'],
  [
    'laterQuestions',
    undefined,
    'questionnaire.later',
    '{"asked":["wordGoalChoice"],"date":"2026-10-30","offerRarityTest":true}',
  ],
  ['questionnaireAnswers', undefined, 'questionnaire.answers', '{"level":"good","why":"play"}'],
  ['firstWeekFrom', undefined, 'firstWeek.from', '"2026-10-24"'],
  ['statisticsConsentDue', undefined, 'statisticsConsent.due', 'true'],
  ['contentUpdateCheckedAt', undefined, 'contentUpdate.checkedAt', '"2026-10-30T08:15:00.000Z"'],
  [
    'remoteSwitches',
    undefined,
    'edition.switches',
    '{"rules":[{"id":"kill","feature":"game","verdict":"off","targets":{}}],"minimums":{},"etag":"\\"v1\\"","clockOffsetMs":0}',
  ],
  ['installId', undefined, 'edition.installId', '"k3f9q2zx7m1c0b8v5n4h"'],
  ['widgetHintShown', undefined, 'game.widgetHintOffered', 'true'],
  ['gameBest', 'guess-word', 'game.bestRight.guess-word', '11'],
  ['gameBestRoundsPassed', 'guess-word', 'game.best.guess-word', '11'],
  [
    'crosswordProgress',
    undefined,
    'crossword.progress',
    '{"date":"2026-10-30","letters":{"0,1":"п"}}',
  ],
  [
    'tracedCrosswordProgress',
    undefined,
    'crossword.traced',
    '{"date":"2026-10-30","puzzle":"w_кіт 0.0 0.1 0.2","found":["w_кіт"]}',
  ],
  [
    'crossingCrosswordProgress',
    undefined,
    'crossword.crossing',
    '{"date":"2026-10-30","puzzle":"w_кіт across 0.0","filled":{"0,1":"і"},"solved":["w_кіт"],"hinted":false,"seconds":42}',
  ],
  [
    'syncPending',
    'settings.theme',
    'sync.pending.settings.theme',
    '{"changedAt":"2026-10-30T08:15:00.000Z","value":"\\"dark\\""}',
  ],
  ['countersCounted', 'w-1', 'counters.counted.w-1', '{"mark":"known","saved":true}'],
  ['countersUnsent', 'w-1', 'counters.unsent.w-1', '{"known":1,"unknown":0,"saved":-1}'],
  [
    'countersRead',
    'w-1',
    'counters.read.w-1',
    '{"readAt":"2026-10-30T08:15:00.000Z","known":3,"unknown":1,"saved":2}',
  ],
  ['syncCursor', undefined, 'sync.cursor', '17'],
  ['syncAccountChangedAt', undefined, 'sync.accountChangedAt', '1793350500000'],
  ['syncCursorAccount', undefined, 'sync.cursorAccount', '"anna@mail.com"'],
  ['syncSyncedAt', undefined, 'sync.syncedAt', '"2026-10-30T08:15:00.000Z"'],
  ['mistakeReportQueue', undefined, 'reports.queue', '[]'],
  ['feedbackQueue', undefined, 'feedback.queue', '[]'],
  ['checkIns', '2026-10-30', 'mood.2026-10-30', '{"date":"2026-10-30","choice":"calm"}'],
  ['correctionsWorkedThrough', 'c-1', 'correctionsWorkedThrough.c-1', 'true'],
  ['curatedCollectionsOpened', 'cc-1', 'curatedCollections.opened.cc-1', 'true'],
  ['historyCleared', '2026-10-30', 'historyCleared.2026-10-30', '{"entries":3,"words":2}'],
  ['weeklySnapshotWeek', undefined, 'analytics.weeklySnapshotWeek', '"2026-10-26"'],
  ['storeReviewAskedAt', undefined, 'storeReview.askedAt', '"2026-10-30T08:15:00.000Z"'],
  [
    'vocabularySizeResults',
    '2026-10-30T08:15:00.000Z',
    'vocabularySize.result.2026-10-30T08:15:00.000Z',
    '{"estimate":7000,"total":12000,"top":3,"date":"2026-10-30"}',
  ],
  ['widgetPinned', undefined, 'widget.pinned', '{"entryId":"w-1","at":"2026-10-30T08:15:00.000Z"}'],
  [
    'ownWords',
    'own-abc123def456',
    'ownWords.own-abc123def456',
    '{"text":"накастлик","meaning":"Тумбочка.","partOfSpeech":"noun","addedAt":"2026-10-30T08:15:00.000Z","editedAt":"2026-10-30T08:15:00.000Z"}',
  ],
  ['ownWordsInFeed', undefined, 'settings.ownWordsInFeed', 'true'],
  ['ownWordsInGames', undefined, 'settings.ownWordsInGames', 'true'],
  ['ownWordsInWidget', undefined, 'settings.ownWordsInWidget', 'true'],
  ['ownWordsInNotifications', undefined, 'settings.ownWordsInNotifications', 'true'],
  [
    'ownWordKnowledge',
    'own-abc123def456',
    'ownWordKnowledge.own-abc123def456',
    '{"mark":"unknown","step":1,"reviewDay":"2026-10-31","learned":false}',
  ],
];

describe('a user state kept by 1.0', () => {
  it('opens with no migration and reads every record back as it was stored', async () => {
    const stored = new Map(storedIn1_0.map(([, , key, text]) => [key, text]));
    const records = new Map(stored);

    const userState = await openUserState({ port: createMemoryUserStatePort(records) });

    expect(records).toEqual(stored);
    for (const [name, id, key, text] of storedIn1_0) {
      const declaration: UserStateRecord<unknown> | UserStateRecords<unknown> =
        userStateRecords[name];
      const record = 'key' in declaration ? declaration : declaration.record(id ?? '');
      expect(record.key, name).toBe(key);
      expect(await userState.read(record), name).toEqual(JSON.parse(text));
    }
    expect(new Set(storedIn1_0.map(([name]) => name))).toEqual(
      new Set(Object.keys(userStateRecords)),
    );
  });
});

// Spec #1861, "User-state schema": the board 11 records, read beside the old ones.
describe('the board 11 user-state records', () => {
  const { fontSize, textSize, readerName, xpLog } = userStateRecords;

  it('keeps the three-step text size under a key of its own, beside the S…XL one', () => {
    expect(textSize.key).toBe('settings.textSize');
    for (const value of ['system', 'larger', 'largest']) {
      expect(textSize.decode(JSON.stringify(value))).toBe(value);
    }
    expect(textSize.decode('"M"')).toBeUndefined();
    expect(fontSize.decode('"XL"')).toBe('XL');
    expect(fontSize.decode('"larger"')).toBeUndefined();
  });

  it('keeps the reader’s name trimmed, from 1 to 24 characters, and reads anything else as absent', () => {
    expect(readerName.key).toBe('settings.readerName');
    expect(readerName.decode('"Олена"')).toBe('Олена');
    expect(readerName.decode(JSON.stringify('я'.repeat(24)))).toBe('я'.repeat(24));
    expect(readerName.decode(JSON.stringify('я'.repeat(25)))).toBeUndefined();
    expect(readerName.decode('""')).toBeUndefined();
    expect(readerName.decode('" Олена"')).toBeUndefined();
    expect(readerName.decode('"Олена "')).toBeUndefined();
  });

  it('reads a reset marker in the XP log, with its local date and time', () => {
    const marker = { kind: 'reset', date: '2026-11-14', at: '2026-11-14T18:30:00.000Z' };

    expect(xpLog.record('x-9').decode(JSON.stringify(marker))).toEqual(marker);
    expect(
      xpLog.record('x-9').decode(JSON.stringify({ ...marker, date: '14.11.2026' })),
    ).toBeUndefined();
  });

  it('syncs the text size and the name by last write wins, and the marker with the XP log', () => {
    expect(syncMarkOf('settings.textSize')).toBe('last-write-wins');
    expect(syncMarkOf('settings.readerName')).toBe('last-write-wins');
    expect(syncMarkOf('xp.x-9')).toBe('union');
  });

  it('opens a user state without them as absent, with no migration', async () => {
    const userState = await openUserState({ port: createMemoryUserStatePort() });

    expect(await userState.read(textSize)).toBeUndefined();
    expect(await userState.read(readerName)).toBeUndefined();
  });
});
