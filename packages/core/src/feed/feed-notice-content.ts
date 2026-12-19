import type { WordCardModel } from '../entries/word-card';
import type { EntryRowModel } from '../entries/entry-row';
import type { WeeklyRecapModel } from './weekly-recap';
import type { FeedNotice } from '../feed-notice';
import type { LocalDate } from '../local-date';
import type { MeaningQuiz } from '../knowledge/meaning-quiz';
import type { LevelMilestone } from '../progress/levels';

/** A day of the first week, the first Active Day after the onboarding day 1. */
export type FirstWeekDay = 1 | 2 | 3 | 4 | 5 | 6 | 7;

/**
 * The Yesterday quiz: three distinct meanings, the Word's own and two of
 * other Words, each its Short Definition or else its primary Definition
 * (ADR 0211), in the order the card shows them; `answered` is the meaning the
 * reader picked, once they did. The card keeps the primary Definition.
 */
export interface YesterdayQuiz extends MeaningQuiz {
  readonly answered?: number;
}

/** Yesterday: the card of the day before's Word of the Day and its quiz. */
export interface YesterdayContent {
  readonly notice: 'yesterday';
  readonly word: WordCardModel;
  readonly quiz: YesterdayQuiz;
}

/**
 * The Weekly Recap's page: the numbers of its week, `folded` once the reader
 * tapped «Готово», and the day's Yesterday under it when both are due.
 */
export interface WeeklyRecapContent {
  readonly notice: 'weeklyRecap';
  /** The numbers its rule read, as the Feed asked for the card. */
  readonly recap: WeeklyRecapModel;
  readonly folded: boolean;
  readonly yesterday: YesterdayContent | undefined;
}

/**
 * What a Feed Notice shows: the Weekly Recap, its page; the first-week card,
 * also its day of the first week; Yesterday, the card of the day before's
 * Word of the Day and its quiz; the Community Word, the row of its Entry and
 * how many readers added it; a level milestone, its Level and the Edition's
 * name for it; «Ціль дня виконано!», the Daily Goal met, the Lemmas of the
 * first Words Seen today and the Streak. The content of a level milestone,
 * «Ціль дня виконано!» and the first-week card follows the reader's Level,
 * History and Streak while it is in the Feed (`FeedNoticeQueue.renewed`).
 */
export type FeedNoticeContent =
  | {
      readonly notice: Exclude<
        FeedNotice,
        | 'weeklyRecap'
        | 'firstWeek'
        | 'yesterday'
        | 'communityWord'
        | 'levelMilestone'
        | 'goalReached'
      >;
    }
  | WeeklyRecapContent
  | {
      readonly notice: 'firstWeek';
      readonly firstWeekDay: FirstWeekDay;
      /** The Streak the seventh day's card names, while the counters show it; none on the other days. */
      readonly streak: number | undefined;
    }
  | YesterdayContent
  | { readonly notice: 'communityWord'; readonly row: EntryRowModel; readonly adds: number }
  | {
      readonly notice: 'levelMilestone';
      /** The level milestone the card is for, which closing it closes. */
      readonly milestone: LevelMilestone;
      /** The reader's Level as the card is made, the milestone or past it, and its name. */
      readonly level: number;
      readonly name: string;
    }
  | {
      readonly notice: 'goalReached';
      /** The Words Seen the day's Daily Goal asked for. */
      readonly goal: number;
      /**
       * The first Words Seen today, in the order Seen, at most
       * `GOAL_REACHED_WORDS`, of those History still holds.
       */
      readonly words: readonly GoalReachedWord[];
      /** The Streak, while the counters show it. */
      readonly streak: number | undefined;
    };

/** A Word «Ціль дня виконано!» names: its Entry, which History may lose, and its Lemma. */
export interface GoalReachedWord {
  readonly entryId: string;
  readonly lemma: string;
}

/** The Feed Notices a page shows: its own, and the Yesterday under a Weekly Recap. */
export function noticesOf(content: FeedNoticeContent): readonly FeedNotice[] {
  return content.notice === 'weeklyRecap' && content.yesterday !== undefined
    ? ['weeklyRecap', 'yesterday']
    : [content.notice];
}

/**
 * What gives the Feed Notices another feature makes for a local day, in any
 * order. `forDay` only reads; `shown`, if any, keeps that one of them came
 * on screen on its local day, such as an offer that spends its day there.
 * `stale`, if any, tells that one of them, got ready before, no longer
 * comes, such as a question the reader has answered elsewhere since.
 */
export interface FeedNotices {
  forDay(day: LocalDate): Promise<readonly FeedNoticeContent[]>;
  shown?(content: FeedNoticeContent, day: LocalDate): Promise<void>;
  stale?(content: FeedNoticeContent): boolean;
}

/** No Feed Notice on any day, as long as no feature makes one. */
export const noFeedNotices: FeedNotices = { forDay: () => Promise.resolve([]) };
