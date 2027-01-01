import type { AnalyticsSink, Visit } from './analytics/analytics';
import type { Edition } from './edition/edition';
import type { FeedNotices } from './feed/feed-notices';
import type { GameHubPick } from './game/game-hub';
import type { GameMode } from './game/game-mode';
import type { NotificationScheduling } from './notifications/notification-plan';
import type { Backend, Clock, ContentReadPort, DueQuizPicksPort, Random, Schedule } from './ports';
import type { StatisticsConsent } from './statistics/statistics-consent';
import type { UserState } from './user-state/user-state';
import type { Widget } from './widget/widget';

/** What `openComposition` opens over: the ports, the Edition and the app run's own parts. */
export interface CompositionDependencies {
  content: ContentReadPort;
  /** The Edition as the app runs it (the Edition in effect, ADR 0203); each module reads of it what it names. */
  edition: Edition;
  userState: UserState;
  clock: Clock;
  random: Random;
  /**
   * The ids of the Words whose media the app bundles as Starter Media (ADR
   * 0099), which the first Cycle opens with; without it, as in tools and
   * tests of other features, the first Cycle orders every Word alike.
   */
  starterWords?: readonly string[];
  /**
   * The names of the Saved lists the app keeps itself, in the Edition's words
   * («Улюблене»), which no Collection may take; without it, none.
   */
  reservedCollectionNames?: readonly string[];
  /**
   * Where the Due Quiz's picks not yet marked stay on this device; without it, as in tools and
   * tests of other features, in memory for this composition.
   */
  dueQuizPicks?: DueQuizPicksPort;
  /**
   * The row chosen on this visit of the Game hub, one for the app run so it outlives a reopen;
   * without it, as in tools and tests of other features, one for this composition.
   */
  gameHubPick?: GameHubPick;
  scheduling?: NotificationScheduling;
  schedule?: Schedule;
  gameModes?: readonly GameMode[];
  /** Feed Notices of each day beside those the Core makes, the Weekly Recap, the first-week card, Yesterday, the offer to save progress and «Може, на сьогодні досить?»; without it, none. */
  feedNotices?: FeedNotices;
  /**
   * The backend (ADR 0064), which the Community Word the Feed shows on a
   * Monday and the Collection Links, which a link opened from outside reads
   * and sharing a Collection makes, reach; without it, as in tests of other
   * features, there is no Community Word, no link is available and none is
   * shared.
   */
  backend?: Pick<Backend, 'collectionLinks' | 'counters'>;
  /** Where the Analytics events go (ADR 0068); without it, as in tools and tests of other features, nowhere. */
  analytics?: AnalyticsSink;
  /** The Statistics consent of this device (ADR 0210); without it, no one is asked. */
  consent?: StatisticsConsent | undefined;
  /** The app run's Visit, which outlives a reopen; without it, this composition's own. */
  visit?: Visit;
  /**
   * Whether the reader is signed in to the Account, which opens apart from
   * the composition; without it, as in tools and tests of other
   * features, the Feed offers no saving of progress.
   */
  signedIn?: () => boolean;
  /**
   * Where an error goes that the Core goes on past, as one following
   * eligibility after a change already written or a write the next launch
   * makes again; without it, the error is left unhandled, which the app's
   * crash reports take.
   */
  reportError?: (error: unknown) => void;
  /** Where the error of a Due Quiz whose questions could not be asked goes; without it, to `reportError`. */
  reportDueQuizError?: (error: unknown) => void;
  /**
   * Writes the Widget Snapshot of the widget for the device, which
   * `changedOutside` calls after a read that changed something; without it,
   * as in tools and tests of other features, nothing is written.
   */
  writeWidgetSnapshot?: (widget: Widget) => void;
  /** Whether the device has home-screen widgets, which the onboarding's «НА ВИДУ!» shows. */
  homeScreenWidgets?: boolean | undefined;
  /**
   * Hears of each write to the user state this composition made, once it is
   * applied, also after it closed, so the shell can read the write again in
   * the composition open by then (`changedOutside`).
   */
  written?: () => void;
}
