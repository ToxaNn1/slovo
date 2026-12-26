import type { FeatureSwitch, Word } from '@slovo/contracts';

import type { Analytics } from '../analytics/analytics';
import type { Edition } from '../edition/edition';
import type { Entries } from '../entries/entries';
import { buildWordCard } from '../entries/word-card';
import type { WeeklyRecap } from './weekly-recap';
import { FEED_NOTICES, type FeedNotice } from '../feed-notice';
import { dateKeyOf, localDateAfter, localDateOf, todayKey, type LocalDate } from '../local-date';
import type { HiddenEntries } from '../mix/hidden-entries';
import { meaningQuiz } from '../knowledge/meaning-quiz';
import { trackPick } from '../analytics/pick-answered';
import type { ActiveDays } from '../progress/active-days';
import { LEVEL_MILESTONES, totalFor } from '../progress/levels';
import type { XpLog } from '../progress/xp-log';
import type { Clock, Random, UserStateChanges } from '../ports';
import type { History, HistoryEntry } from '../saved/history';
import type { TextComparison } from '../text/text-comparison';
import { seededRandomOf } from '../game/seeded-random';
import { inGames, ofGames } from '../entries/in-games';
import type { UserState } from '../user-state/user-state';
import { createSubscribers } from '../in-turn';
import { readCountersShown, type CountersShown } from '../settings/counters-shown';
import { userStateRecords } from '../user-state-schema';
import {
  noticesOf,
  type FeedNoticeContent,
  type FeedNotices,
  type FirstWeekDay,
  type GoalReachedWord,
  type YesterdayContent,
  type YesterdayQuiz,
} from './feed-notice-content';
export {
  noFeedNotices,
  noticesOf,
  type FeedNoticeContent,
  type FeedNotices,
  type FirstWeekDay,
  type GoalReachedWord,
  type YesterdayContent,
  type YesterdayQuiz,
} from './feed-notice-content';

/**
 * The Feed Notices as the Feed asks for them: one at a time, in the order of
 * `FEED_NOTICES`, each closed for its local day once swiped past.
 */
export interface FeedNoticeQueue {
  /**
   * The first Feed Notice of the local day `day` that is neither closed for
   * the day nor among `inSession`, the Feed Notices of the day the Feed shows
   * already. It reads what is Seen so far and predicts nothing: the Entry on
   * screen counts once the reader leaves it Seen. It only reads.
   */
  nextFor(
    day: LocalDate,
    inSession: ReadonlySet<FeedNotice>,
  ): Promise<FeedNoticeContent | undefined>;
  /**
   * Keeps that `content` of the local day `day` came on screen: the offer to
   * save progress counts its day, and each source of Feed Notices is told.
   */
  shown(content: FeedNoticeContent, day: LocalDate): Promise<void>;
  /**
   * The change that closes `content` for the local day `date`
   * (`YYYY-MM-DD`), the Yesterday under a Weekly Recap too; a level milestone
   * it closes for good, so it comes once.
   */
  close(content: FeedNoticeContent, date: string): Promise<UserStateChanges>;
  /**
   * The change that folds the Weekly Recap of the local day `date` away
   * («Готово»): it is closed for that Monday, the only day it comes.
   */
  fold(date: string): Promise<UserStateChanges>;
  /** The change that brings the Weekly Recap folded on the local day `date` back («Повернути»). */
  restore(date: string): Promise<UserStateChanges>;
  /** Sends the meaning `option` picked in the quiz of `yesterday` to Analytics as `pickAnswered` (ticket #2617). */
  quizAnswered(yesterday: YesterdayContent, option: number): void;
  /**
   * `content`, got ready before, as it stands now, the same object while
   * nothing changed: a level milestone with the reader's Level once it rose,
   * «Ціль дня виконано!» naming only the Words History still holds, and it
   * and the first-week card with the Streak as the counters show it. None
   * once it no longer comes: the Daily Goal question once the reader chose a
   * Daily Goal elsewhere, as in Settings.
   */
  renewed(content: FeedNoticeContent): FeedNoticeContent | undefined;
  /** Whether `content`, got ready before, is no longer as `renewed` gives it: changed, or gone. */
  stale(content: FeedNoticeContent): boolean;
  /** Calls `listener` after each change that may leave a Feed Notice stale. Returns the call that stops it. */
  subscribeStale(listener: () => void): () => void;
}

const {
  feedNoticesClosed,
  levelMilestonesClosed,
  firstWeekFrom,
  wordOfTheDayArchive,
  noCounters,
  streakShown: streakShownRecord,
  saveProgressOffered,
} = userStateRecords;

/** The distinct Entries Seen on a local day after which the Feed asks «Може, на сьогодні досить?». */
export const ENOUGH_FOR_TODAY_SEEN = 50;

const FIRST_WEEK_DAYS = 7;

const isFirstWeekDay = (day: number): day is FirstWeekDay => day >= 1 && day <= FIRST_WEEK_DAYS;

/** The most Words «Ціль дня виконано!» names. */
const GOAL_REACHED_WORDS = 3;

/** The most days the save-progress Feed Notice comes on. */
const SAVE_PROGRESS_MOST_DAYS = 2;

/** A Feed Notice the Core makes: what it shows on the local day `day`, if it comes. */
type NoticeRule = (day: LocalDate) => Promise<FeedNoticeContent | undefined>;

/** The change that keeps the Feed Notices closed on the local day `date` as `update` leaves them. */
async function closedChange(
  userState: Pick<UserState, 'read'>,
  date: string,
  update: (notices: Set<FeedNotice>) => void,
): Promise<UserStateChanges> {
  const closed = await userState.read(feedNoticesClosed);
  const notices = new Set(closed?.date === date ? closed.notices : []);
  update(notices);
  return feedNoticesClosed.change({ date, notices: [...notices] });
}

/** The change that closes the Feed Notice for the local day `date` (`YYYY-MM-DD`), as `FeedNoticeQueue.close`. */
export async function closeNotice(
  userState: Pick<UserState, 'read'>,
  content: FeedNoticeContent,
  date: string,
): Promise<UserStateChanges> {
  const change = await closedChange(userState, date, (notices) => {
    for (const notice of noticesOf(content)) notices.add(notice);
  });
  if (content.notice !== 'levelMilestone') return change;
  const levels = new Set((await userState.read(levelMilestonesClosed)) ?? []);
  return new Map([...change, ...levelMilestonesClosed.change([...levels.add(content.milestone)])]);
}

/**
 * Opens the Feed Notices: those the Core makes, the Weekly Recap, the
 * first-week card, Yesterday, a level milestone, the offer to save progress
 * and «Може, на сьогодні досить?», beside those of `sources`, each Feed
 * Notice under its Feature Switch.
 */
export function openFeedNotices({
  edition,
  userState,
  clock,
  entries,
  hiddenEntries,
  history,
  xpLog,
  activeDays,
  weeklyRecap,
  signedIn,
  sources,
  comparison,
  seeded = seededRandomOf,
  analytics,
}: {
  edition: Pick<Edition, 'levels' | 'isFeatureEnabled'>;
  userState: UserState;
  clock: Clock;
  entries: Entries;
  hiddenEntries: Pick<HiddenEntries, 'has'>;
  history: Pick<History, 'list' | 'subscribe'>;
  xpLog: Pick<XpLog, 'state' | 'reachedOn' | 'subscribe'>;
  activeDays: Pick<ActiveDays, 'days' | 'streak' | 'subscribe'>;
  /** The Weekly Recap, read only when asked: it opens after the Feed. */
  weeklyRecap: () => Pick<WeeklyRecap, 'of'>;
  signedIn: (() => boolean) | undefined;
  /** The Feed Notices other features make. */
  sources: readonly FeedNotices[];
  /** The Edition's text comparison, which tells the meanings of a Yesterday quiz apart and fits its Distractors to the Word's form. */
  comparison: Pick<TextComparison, 'key' | 'isReflexive' | 'lowerCase'>;
  /** The random port of a seed, which orders a Yesterday quiz the same all its day. */
  seeded?: (seed: string) => Random;
  /** Where each meaning picked in a Yesterday quiz goes as `pickAnswered`. */
  analytics?: Pick<Analytics, 'track'>;
}): FeedNoticeQueue {
  const on = (feature: FeatureSwitch) => edition.isFeatureEnabled(feature);

  /**
   * Where the counters show, as last read: each `nextFor` reads it before
   * making the Feed Notices, and a change of «Без лічильників» reads it again,
   * so the Feed Notices it made follow it.
   */
  let counters: CountersShown | undefined;
  const countersChanged = createSubscribers();
  const readCounters = async () => {
    counters = await readCountersShown({ edition, userState });
    return counters;
  };
  userState.watch((written) => {
    if (!written.has(noCounters.key) && !written.has(streakShownRecord.key)) return;
    readCounters().then(
      () => {
        countersChanged.tell();
      },
      () => undefined,
    );
  });

  /** The Streak a Feed Notice names, while the counters show it. */
  const streakShown = () =>
    counters?.statisticsStreak === true ? activeDays.streak.streak : undefined;
  /** The Streak the first-week card of `firstWeekDay` names: only the seventh names one. */
  const firstWeekStreak = (firstWeekDay: FirstWeekDay) =>
    firstWeekDay === FIRST_WEEK_DAYS ? streakShown() : undefined;

  /** «Твій тиждень» on the first open of a local Monday, when the week before has one. */
  const weeklyRecapRule: NoticeRule = async (day) => {
    const recap = await weeklyRecap().of(day);
    return recap === undefined
      ? undefined
      : { notice: 'weeklyRecap', recap, folded: false, yesterday: undefined };
  };

  /**
   * The first week: on each of the first 7 Active Days from the day the reader
   * finished the onboarding, the first-week card of that day, so a missed
   * calendar day eats no card. A reader who finished the onboarding before
   * 0.8.13 has no first week. No later day has the number of a closed card,
   * so it never comes back.
   */
  const firstWeek: NoticeRule = async (day) => {
    const from = await userState.read(firstWeekFrom);
    if (from === undefined || !on('firstWeek')) return undefined;
    const date = dateKeyOf(day);
    const before = [...activeDays.days].filter((active) => active >= from && active < date);
    const firstWeekDay = before.length + 1;
    return isFirstWeekDay(firstWeekDay)
      ? { notice: 'firstWeek', firstWeekDay, streak: firstWeekStreak(firstWeekDay) }
      : undefined;
  };

  /** The key of each meaning of a Yesterday quiz made, which `pickAnswered` names the meanings by. */
  const keysOf = new WeakMap<YesterdayQuiz, readonly string[]>();

  /** The last Yesterday quiz made, by its day and Word: one order all the day, made once. */
  const noQuiz = { key: '', quiz: Promise.resolve(undefined) };
  let lastQuiz: { readonly key: string; readonly quiz: Promise<YesterdayQuiz | undefined> } =
    noQuiz;

  /**
   * The Yesterday quiz of `word`, the Word of the Day of `dayBefore`, over
   * the Words within the Rarity Range not Hidden. A read that fails is
   * tried again on the next call.
   */
  function quizOf(word: Word, dayBefore: string): Promise<YesterdayQuiz | undefined> {
    const key = `${dayBefore}:${word.id}`;
    if (lastQuiz.key !== key) {
      const quiz = entries.wordsInRarityRange().then((words) => {
        // A Word kept out of the games has no quiz, and no other gives it a meaning (ADR 0232).
        if (!inGames(word)) return undefined;
        const keyed = meaningQuiz(
          word,
          ofGames(words).filter((other) => other.id !== word.id && !hiddenEntries.has(other.id)),
          seeded(`yesterday:${key}`),
          comparison,
        );
        if (keyed === undefined) return undefined;
        keysOf.set(keyed.quiz, keyed.keys);
        return keyed.quiz;
      });
      const made = { key, quiz };
      lastQuiz = made;
      quiz.catch(() => {
        if (lastQuiz === made) lastQuiz = noQuiz;
      });
    }
    return lastQuiz.quiz;
  }

  /**
   * Yesterday («Памʼятаєш учорашнє слово?»): the card of the Word of the Day
   * the archive keeps for the day before, while that Word is neither Hidden
   * nor Retired, and its quiz, while the other Words give two more meanings.
   * The archive keeps a Word only once its card was Seen. It reads the
   * archive, so it needs the Feature Switches `yesterday` and
   * `wordOfTheDayArchive` both on.
   */
  const yesterday: NoticeRule = async (day) => {
    if (!on('yesterday') || !on('wordOfTheDayArchive')) return undefined;
    const dayBefore = dateKeyOf(localDateAfter(day, -1));
    const wordId = await userState.read(wordOfTheDayArchive.record(dayBefore));
    if (wordId === undefined || hiddenEntries.has(wordId)) return undefined;
    const word = await entries.get(wordId);
    if (word?.kind !== 'word' || word.retired) return undefined;
    const quiz = await quizOf(word, dayBefore);
    if (quiz === undefined) return undefined;
    return { notice: 'yesterday', word: await buildWordCard({ word, entries }), quiz };
  };

  /**
   * A level milestone (ADR 0066): once the reader reaches Level 5, 10 or 20,
   * only the highest one reached by the local day, from the day the XP log
   * reached it on, until closed, which is for good on this device. The lower
   * ones close silently with it: a reader who reaches 20 never sees 10 or 5
   * after it, while one who reaches 5, and 10 later, sees each. The card says
   * the reader's Level and its name as it is made, so a reader past the
   * milestone never reads a Level below their own. None while the Level is
   * off or the reader hides the counters («Без лічильників»).
   */
  const levelMilestone: NoticeRule = async (day) => {
    const reader = xpLog.state.level;
    if (reader === undefined) return undefined;
    if (!(counters ?? (await readCounters())).levelMilestoneNotice) return undefined;
    const date = dateKeyOf(day);
    const milestone = LEVEL_MILESTONES.find((each) => {
      const reached = xpLog.reachedOn(totalFor(edition.levels, each));
      return reached !== undefined && reached <= date;
    });
    const closed = (await userState.read(levelMilestonesClosed)) ?? [];
    if (milestone === undefined || closed.includes(milestone)) return undefined;
    return { notice: 'levelMilestone', milestone, level: reader.level, name: reader.name };
  };

  /**
   * The offer to save progress (spec #1358 story 70): to a reader with no
   * Account, on the day today's Active Day brings the Streak to 3 and on the
   * day the reader reaches Level 1. It comes on at most two days in total,
   * those it was shown on, kept on this device; on such a day it comes again.
   * None while the Profile or the Account is off, or without `signedIn`.
   */
  const saveProgress: NoticeRule = async (day) => {
    if (signedIn === undefined || signedIn()) return undefined;
    if (!on('profile') || !on('account')) return undefined;
    const date = dateKeyOf(day);
    const streakDay = activeDays.streak.streak === 3 && activeDays.days.has(date);
    const firstLevel =
      xpLog.state.level !== undefined && xpLog.reachedOn(totalFor(edition.levels, 1)) === date;
    if (!streakDay && !firstLevel) return undefined;
    const offered = (await userState.read(saveProgressOffered)) ?? [];
    return offered.includes(date) || offered.length < SAVE_PROGRESS_MOST_DAYS
      ? { notice: 'saveProgress' }
      : undefined;
  };

  /**
   * History's entries Seen on the local day, newest first. History lists the
   * newest first, so the read stops at the first entry of an earlier day
   * rather than reading the date of every entry on each card (app pass 06.12).
   */
  function seenOn(day: LocalDate): HistoryEntry[] {
    const date = dateKeyOf(day);
    const seen: HistoryEntry[] = [];
    for (const entry of history.list) {
      const seenDate = dateKeyOf(localDateOf(entry.seenAt, clock));
      if (seenDate < date) break;
      if (seenDate === date) seen.push(entry);
    }
    return seen;
  }

  /**
   * «Може, на сьогодні досить?» (ADR 0066): once the distinct Entries Seen on
   * the local day, the Word of the Day included, reach 50. It has no setting
   * and never locks the Feed.
   */
  const enoughForToday: NoticeRule = (day) => {
    if (!on('enoughForToday')) return Promise.resolve(undefined);
    const seen = new Set(seenOn(day).map(({ entryId }) => entryId));
    return Promise.resolve(
      seen.size >= ENOUGH_FOR_TODAY_SEEN ? { notice: 'enoughForToday' } : undefined,
    );
  };

  /**
   * «Ціль дня виконано!»: once today's Daily Goal is met; closed, it is gone
   * for the day, and the goal is met once a day. None while the reader hides
   * the counters («Без лічильників», ADR 0066).
   */
  const goalReached: NoticeRule = async (day) => {
    const goal = xpLog.state.dailyGoal;
    if (goal?.met !== true) return undefined;
    if (!(counters ?? (await readCounters())).goalReachedNotice) return undefined;
    const today = seenOn(day)
      .sort((one, other) => one.seenAt.getTime() - other.seenAt.getTime())
      .map(({ entryId }) => entryId);
    const words: GoalReachedWord[] = [];
    for (const entryId of today) {
      if (words.length === GOAL_REACHED_WORDS) break;
      const entry = await entries.get(entryId);
      if (entry?.kind === 'word') words.push({ entryId, lemma: entry.lemma });
    }
    return { notice: 'goalReached', goal: goal.goal, words, streak: streakShown() };
  };

  // A Daily Goal met while the reader hides the counters closes its card for
  // the day: showing them again later celebrates nothing late.
  xpLog.subscribe(() => {
    if (!on('goalReachedCard') || xpLog.state.dailyGoal?.met !== true) return;
    const date = todayKey(clock);
    void (async () => {
      if ((await readCountersShown({ edition, userState })).goalReachedNotice) return;
      const closed = await userState.read(feedNoticesClosed);
      if (closed?.date === date && closed.notices.includes('goalReached')) return;
      await userState.write(
        await closedChange(userState, date, (notices) => notices.add('goalReached')),
      );
    })().catch(() => undefined);
  });

  /** `content` as the reader's Level, History and Streak stand now, the same object while nothing changed. */
  function live(content: FeedNoticeContent): FeedNoticeContent {
    switch (content.notice) {
      case 'levelMilestone': {
        const reader = xpLog.state.level;
        return reader !== undefined && reader.level > content.level
          ? { ...content, level: reader.level, name: reader.name }
          : content;
      }
      case 'goalReached': {
        const held = new Set(history.list.map(({ entryId }) => entryId));
        const words = content.words.filter(({ entryId }) => held.has(entryId));
        const streak = streakShown();
        return words.length === content.words.length && streak === content.streak
          ? content
          : { ...content, words, streak };
      }
      case 'firstWeek': {
        const streak = firstWeekStreak(content.firstWeekDay);
        return streak === content.streak ? content : { ...content, streak };
      }
      default:
        return content;
    }
  }

  const renewed = (content: FeedNoticeContent) =>
    sources.some((source) => source.stale?.(content) ?? false) ? undefined : live(content);

  const rules = [
    weeklyRecapRule,
    firstWeek,
    yesterday,
    levelMilestone,
    saveProgress,
    goalReached,
    enoughForToday,
  ];

  return {
    quizAnswered({ word, quiz }, option) {
      trackPick(analytics, {
        mode: 'yesterday-quiz',
        entryId: word.wordId,
        keys: keysOf.get(quiz) ?? [],
        chosen: option,
        right: option === quiz.right,
      });
    },
    async nextFor(day, inSession) {
      await readCounters();
      const [made, given, closed] = await Promise.all([
        Promise.all(rules.map((rule) => rule(day))),
        Promise.all(sources.map((source) => source.forDay(day))),
        userState.read(feedNoticesClosed),
      ]);
      const date = dateKeyOf(day);
      const closedToday = new Set(closed?.date === date ? closed.notices : []);
      const contents = [
        ...made.flatMap((each) => (each === undefined ? [] : [each])),
        ...given.flat(),
      ];
      const due = FEED_NOTICES.flatMap((notice) =>
        closedToday.has(notice) || inSession.has(notice)
          ? []
          : contents.filter((each) => each.notice === notice),
      );
      const first = due[0];
      if (first?.notice !== 'weeklyRecap') return first;
      // The Weekly Recap and Yesterday share one page, the week first.
      const yesterday = due.find((each): each is YesterdayContent => each.notice === 'yesterday');
      return { ...first, yesterday };
    },
    async shown(content, day) {
      await Promise.all(sources.map((source) => source.shown?.(content, day) ?? Promise.resolve()));
      if (content.notice !== 'saveProgress') return;
      const date = dateKeyOf(day);
      const offered = (await userState.read(saveProgressOffered)) ?? [];
      if (!offered.includes(date))
        await userState.write(saveProgressOffered.change([...offered, date]));
    },
    renewed,
    stale: (content) => renewed(content) !== content,
    // The Daily Goal, the only answer given elsewhere, and the Level are records of the XP log.
    subscribeStale(listener) {
      const stops = [
        xpLog.subscribe(listener),
        history.subscribe(listener),
        activeDays.subscribe(listener),
        countersChanged.subscribe(listener),
      ];
      return () => {
        for (const stop of stops) stop();
      };
    },
    close: (content, date) => closeNotice(userState, content, date),
    fold: (date) => closedChange(userState, date, (notices) => notices.add('weeklyRecap')),
    restore: (date) => closedChange(userState, date, (notices) => notices.delete('weeklyRecap')),
  };
}
