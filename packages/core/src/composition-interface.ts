import type { CollectionLinkCopy } from './collection-links/copy-collection';
import type { CollectionSharing } from './collection-links/share-collection';
import type { CommunityCounters } from './community-counters/counter-deltas';
import type { CorrectionTypes } from './dashboard/correction-types';
import type { CuratedCollections } from './dashboard/curated-collections';
import type { Dashboard } from './dashboard/dashboard';
import type { DataExport } from './data-export/data-export';
import type { Entries } from './entries/entries';
import type { EntryRowModel } from './entries/entry-row';
import type { RarityRangeSetting } from './entries/rarity-range';
import type { Mix } from './entries/mix';
import type { Feed } from './feed/feed';
import type { AnyEntryCard } from './feed/feed-card';
import type { WeeklyRecap } from './feed/weekly-recap';
import type { DailyCrossword } from './game/daily-crossword';
import type { Flashcards } from './game/flashcards';
import type { Game } from './game/game';
import type { GameHub } from './game/game-hub';
import type { DueQuiz } from './due-quiz/due-quiz';
import type { Knowledge } from './knowledge/knowledge';
import type { ChosenMix } from './mix/chosen-mix';
import type { HiddenEntries } from './mix/hidden-entries';
import type { Hiding } from './mix/hiding';
import type { RarityTest } from './mix/rarity-test';
import type { VocabularySize } from './vocabulary-size/vocabulary-size';
import type { MoodCheckIns } from './mood/mood';
import type { Notifications } from './notifications/notifications';
import type { Onboarding } from './onboarding/onboarding';
import type { NotificationKind } from './ports';
import type { Badges } from './progress/badges';
import type { Progress } from './progress/progress';
import type { StreakBreak } from './progress/streak-break';
import type { StreakReturn } from './progress/streak-return';
import type { XpLog } from './progress/xp-log';
import type { Questionnaire } from './questionnaire/questionnaire';
import type { OwnWords } from './own-words/own-words';
import type { Collections } from './saved/collections';
import type { Favorites } from './saved/favorites';
import type { History } from './saved/history';
import type { WordOfTheDayArchive } from './saved/word-of-the-day-archive';
import type { RecentQueries } from './search/recent-queries';
import type { Search } from './search/search';
import type { ReaderName } from './settings/reader-name';
import type { ProgressShareCards } from './share/progress-share-cards';
import type { StoreReview } from './store-review/store-review';
import type { ShareCardFormat, ShareCardKind } from './analytics/analytics';
import type { DailyWallpaper } from './share/daily-wallpaper';
import type { Spotlight } from './spotlight/spotlight';
import type { Widget } from './widget/widget';

/**
 * The Core features that open once the Language Pack is open, linked to each
 * other inside the composition, so a shell subscribes to what it draws and
 * holds no rule between them. The settings open before the
 * Language Pack and stay apart. Its `hide` and `unhide` hold the rules of
 * the card's hide action and of the Hidden screen, each with its undo, so the
 * shell only shows the action sheet and the toast.
 */
export interface Composition extends Hiding {
  /** The Feed of the app session. */
  readonly feed: Feed;
  /** The Dashboard, the home's blocks for the local day. */
  readonly dashboard: Dashboard;
  /** The Correction Types, the rail's tiles and each type's Corrections; none with `correctionTypes` off. */
  readonly correctionTypes: CorrectionTypes;
  /** The Curated Collections, the «SLOVO пропонує» rail's cards; none with `curatedCollections` off. */
  readonly curatedCollections: CuratedCollections;
  /** The daily Mood check-in the Dashboard asks; asking and asking nothing with `mood` off. */
  readonly mood: MoodCheckIns;
  /** Favorites, which a heart tapped anywhere changes. */
  readonly favorites: Favorites;
  /** Collections, which the sheet and the Collections screens change. */
  readonly collections: Collections;
  /** The reader's Own Words; none with `ownWords` off. */
  readonly ownWords: OwnWords;
  /** The recipient's side of a Collection Link: its preview and «Додати собі». */
  readonly collectionLinkCopy: CollectionLinkCopy;
  /** The sender's side of a Collection Link: «Поділитися посиланням» of a Collection's menu. */
  readonly collectionSharing: CollectionSharing;
  /** History, which the Feed records in the same write as Seen. */
  readonly history: History;
  /** Builds the reader's Data export of this Edition from the user state, at the Clock's now (ADR 0135). */
  readonly dataExport: () => Promise<DataExport>;
  /**
   * The Word of the Day archive «Слова дня», the days whose Word of the Day's
   * card was Seen. Opening a Word from it makes nothing Seen: open
   * it with `entryCard`.
   */
  readonly wordOfTheDayArchive: WordOfTheDayArchive;
  /** The Hidden Entries, eligible nowhere until restored. */
  readonly hiddenEntries: HiddenEntries;
  /** The Mix, whose Categories out of it are the Hidden Categories. */
  readonly mix: Mix;
  /**
   * The Mix as the reader chose it now on «Теми», which the Mix keeps after;
   * while the reader is there, each change of the Mix, the Rarity Range or
   * the Hidden Entries stands at once and the Cycle, the plan, the Feed and
   * the Game follow them all once the reader leaves (see `Eligibility.hold`).
   */
  readonly chosenMix: ChosenMix;
  /** The Knowledge Marks, which an Entry card's «Знаю» and «Не знаю» change. */
  readonly knowledge: Knowledge;
  /** The Due Quiz «Перевір себе» on the «Вчу» list; no questions with `dueQuiz` off. */
  readonly dueQuiz: DueQuiz;
  /** The Community Counters, which the reader's own Knowledge Marks and Favorites change. */
  readonly communityCounters: CommunityCounters;
  /**
   * Progress: the Streak and the Best Streak, derived from the Active Days,
   * the stats sheet's counts, which a heart, a Collection change and a Seen
   * Entry change at once, the Game's best result and the knowledge counts.
   */
  readonly progress: Progress;
  /**
   * The XP log: the XP the Game's learning actions earn and the Daily Goals
   * set, kept per Edition, and the total, today's XP and today's Daily Goal
   * derived from it, which the XP bar shows (ADR 0066).
   */
  readonly xpLog: XpLog;
  /** The Badges: kept milestones the Edition chooses from the Core's catalogue of conditions (ADR 0066). */
  readonly badges: Badges;
  /** The Break: a pause of the Streak the reader starts, up to 7 days, once every 30 days (ADR 0066). */
  readonly streakBreak: StreakBreak;
  /** The Streak return: a Streak one missed day broke, offered back once in any 30 days (ADR 0244). */
  readonly streakReturn: StreakReturn;
  /** The reader's optional name on the Profile, which syncs and reaches no Analytics. */
  readonly readerName: ReaderName;
  /** The Weekly Recap, whose numbers its Feed Notice shows on a local Monday. */
  readonly weeklyRecap: WeeklyRecap;
  /** The progress Share Cards on offer today: a Level reached, a Badge earned, a Streak milestone. */
  readonly progressShareCards: ProgressShareCards;
  /** Whether to show the system request for an App Store rating at a moment of success (seo-004). */
  readonly storeReview: StoreReview;
  /**
   * Tells the composition the app is in the foreground: it came back from the
   * background, or the shell's timer fired when the next local day started
   * while it was open (see `untilNextLocalDay`). The composition decides
   * whether a new local day started and turns to it in one fixed order: the
   * morning Word becomes the Word of the Day, today an Active Day, the
   * notification plan is made again and the Feed opens the day. On the same
   * day it only reads the permission again and plans by it. It runs in turn
   * with an Entry opened from a notification or the widget, so the two never
   * run side by side. Should every try to plan the Game's offers have failed,
   * the Game tries again.
   */
  resume(): Promise<void>;
  /** The Notification times, the notification sound and the plan, kept on this device. */
  readonly notifications: Notifications;
  /**
   * The Game: the Game Modes on offer, which a hide, a restore or a Mix change
   * may stop or let start, and the Game in play, kept in memory for the session.
   */
  readonly game: Game;
  /** Flashcards: a deal of Words answered with Knowledge Marks, kept in memory for the session. */
  readonly flashcards: Flashcards;
  /**
   * The hub of the Games: the row chosen among the modes on offer and
   * Flashcards, and what «Грати» on it does, a mode's rules first included.
   */
  readonly gameHub: GameHub;
  /**
   * The onboarding, which opens on launch until the reader finishes it: its
   * steps, with SLOVO ID last when the Edition has the Account, the ask for
   * permission, and its sample notification, taken from the plan.
   */
  readonly onboarding: Onboarding;
  /** The questionnaire past the onboarding: its later questions through Feed Notices and the retake in Settings. */
  readonly questionnaire: Questionnaire;
  /**
   * Search, over every live Entry that is not Hidden, the Mix and the Rarity
   * Ceiling aside; nothing while the Edition turns it off. Open
   * what it finds with `openedFromSearch`.
   */
  readonly search: Search;
  /** The last 10 queries a Search result was opened from, kept on this device. */
  readonly recentQueries: RecentQueries;
  /** The Rarity Test, which draws the Words it asks about and sets the Rarity Range by the answers. */
  readonly rarityTest: RarityTest;
  /**
   * The Vocabulary Size Test «Скільки слів ти знаєш?», which estimates how
   * many Words of the Language Pack the reader knows and sets the top of the
   * Rarity Range.
   */
  readonly vocabularySize: VocabularySize;
  /** The Rarity Range, the one «Рідкість» setting every surface obeys. */
  readonly rarityRange: RarityRangeSetting;
  /**
   * The Daily Crossword: today's crossing one with the progress this device
   * made in it, the one its card and its screen both draw, turning with the
   * day; none on a day no pattern fills or while it is off.
   */
  readonly dailyCrossword: DailyCrossword;
  /**
   * The Entry card of any Entry, Retired or not, for a screen that opens a
   * kept Entry or the Synonym Row a Word card links back to; nothing for an id the Language Pack doesn't have. The card of
   * today's Word of the Day carries its day, and the card of an Entry due for
   * Review is a Review (`review`), as in the Feed. Opening it never
   * makes the Entry Seen: Seen comes from the Feed, a notification or the
   * widget, never from Search.
   */
  entryCard(entryId: string): Promise<AnyEntryCard | undefined>;
  /**
   * Opens a Word from a notification: its Entry card, like `entryCard`, once
   * it is Seen, in History and today is an Active Day, in one write. It joins
   * History as the Word of the Day's card only if it is today's Word of the
   * Day, which on a new day is the Word of its morning notification. A
   * Hidden or Retired Word opens as a kept Entry and is Seen only if it is
   * still eligible, so a Hidden Entry never re-enters History. Nothing for
   * an id the Language Pack doesn't have: the Feed opens instead. Opening it
   * again writes nothing new. On a new local day it turns the composition to
   * the day, as `resume` does, with today's Active Day in the Word's write.
   */
  openedFromNotification(entryId: string): Promise<AnyEntryCard | undefined>;
  /**
   * Opens an Entry from a Search result: its Entry card, like `entryCard`.
   * It writes nothing, so the Entry is not Seen and History stays as it was.
   */
  openedFromSearch(entryId: string): Promise<AnyEntryCard | undefined>;
  /** The row model of any Entry, Retired or not, for a list; nothing for an id the Language Pack doesn't have. */
  entryRow(entryId: string): Promise<EntryRowModel | undefined>;
  /**
   * The live Entries of one Category of the kind's list, Words or
   * Corrections, in the Language Pack's order, a Retired one left out and the
   * Mix aside, for the Category screens. Like Search, it makes nothing Seen
   * and writes nothing.
   */
  categoryEntries: Entries['ofCategory'];
  /**
   * The home-screen widget: the Widget Snapshot the app writes for it, and an
   * Entry opened from it.
   */
  readonly widget: Widget;
  /**
   * The Analytics events of what the shell draws and plays (ADR 0068): sent
   * only while sharing is allowed, and never failing.
   */
  readonly analytics: {
    pronunciationPlayed(entryId: string): Promise<void>;
    wordHistoryOpened(entryId: string): Promise<void>;
    screenViewed(screen: string): Promise<void>;
    /** Tells of a Subcategory's screen viewed (ADR 0239); it never fails. */
    subcategoryViewed(categoryId: string, subcategoryId: string): Promise<void>;
    /** The reader tapped the named control on the screen; a control id that is no plain name sends nothing. */
    controlTapped(screen: string, control: string): Promise<void>;
    /**
     * The reader sent a Share Card from the system share sheet; an Entry
     * Share Card names its Entry, which the Community Counters count shared.
     */
    shareCardShared(card: ShareCardKind, entryId?: string): Promise<void>;
    /** The reader saved a Share Card to Photos in this format; no Community Counter counts it. */
    shareCardSaved(card: ShareCardKind, format: ShareCardFormat): Promise<void>;
    /** The reader put this app icon on the home screen: `settingChanged` with the setting `appIcon`. */
    appIconChosen(icon: string): Promise<void>;
    /** The reader opened the app from a notification of this kind. */
    notificationOpened(kind: NotificationKind): Promise<void>;
    /** The app came to the foreground: a Visit begins. */
    sessionStarted(): Promise<void>;
    /** The app left the foreground: the Visit begun last ends, with how long it ran. */
    sessionEnded(): Promise<void>;
  };
  /** The iPhone search: the Spotlight Snapshot the app hands its native module. */
  readonly spotlight: Spotlight;
  /** The daily wallpaper: the Words of the Day the app writes ahead for the App Intent «Шпалери зі словом дня». */
  readonly dailyWallpaper: DailyWallpaper;
  /**
   * Takes a change of the user state made outside the composition: a sync
   * pull that wrote, a Patch or a changed Feature Switch (ADR 0237). Each
   * module that keeps records in memory reads them again in place, so every
   * handle taken before stays live, and tells its subscribers only when what
   * it shows changed; a change asked for meanwhile is kept, never overwritten
   * by what was read before it. The Game in play is read once it ends. After
   * a read that changed something, the Widget Snapshot is written again
   * through `writeWidgetSnapshot`.
   */
  changedOutside(): Promise<void>;
  /**
   * Closes the composition, once the shell opened another over the same user
   * state: from then on it hands the device no plan, and the Game tries no
   * planning of its offers again. A write through it still reaches the user
   * state, such as the reader's tap on a screen drawn with it, and
   * `written` hears of it, so the composition open now reads it again.
   * What it reads stays as it was. Resolves once the writes and the plans it
   * had under way end; never rejects.
   */
  close(): Promise<void>;
}
