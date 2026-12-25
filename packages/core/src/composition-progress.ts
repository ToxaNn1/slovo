import type { ReadsAgain } from './read-again';
import type { CompositionSession } from './composition-parts';
import type { CommunityCounters } from './community-counters/counter-deltas';
import type { EntryEvents } from './composition-analytics';
import type { EntryRows } from './entries/entry-row';
import { createWeeklyRecap, type WeeklyRecap } from './feed/weekly-recap';
import type { Game } from './game/game';
import type { Knowledge } from './knowledge/knowledge';
import type { OwnWords } from './own-words/own-words';
import type { ActiveDays } from './progress/active-days';
import { openBadges, type Badges } from './progress/badges';
import { openProgress, type Progress } from './progress/progress';
import type { XpLog } from './progress/xp-log';
import { openCollections, type Collections } from './saved/collections';
import { openFavorites, type Favorites } from './saved/favorites';
import type { History } from './saved/history';

/** What the reader kept and how far they came: Favorites, Collections, the Badges, Progress and the Weekly Recap. */
export interface ProgressParts {
  readonly favorites: Favorites & ReadsAgain;
  readonly collections: Collections & ReadsAgain;
  readonly badges: Badges;
  readonly progress: Progress & ReadsAgain;
  readonly weeklyRecap: WeeklyRecap;
}

/**
 * Opens Favorites and Collections side by side, a heart counted for the
 * Community Counters and sent as an Analytics event, then the Badges, then
 * Progress and the Weekly Recap, which read them.
 */
export async function openProgressParts({
  session: { edition, userState, clock, random, comparison, analytics },
  rows,
  history,
  game,
  knowledge,
  ownWords,
  xpLog,
  activeDays,
  communityCounters,
  entryEvent,
  reservedCollectionNames,
}: {
  session: CompositionSession;
  rows: EntryRows;
  history: History;
  game: Game;
  knowledge: Knowledge;
  ownWords: OwnWords;
  xpLog: XpLog;
  activeDays: ActiveDays;
  communityCounters: Pick<CommunityCounters, 'countSaved'>;
  entryEvent: EntryEvents['entryEvent'];
  /** The names of the Saved lists the app keeps itself, which no Collection takes. */
  reservedCollectionNames: readonly string[];
}): Promise<ProgressParts> {
  const [favorites, collections] = await Promise.all([
    openFavorites({
      rows,
      userState,
      clock,
      sortLocale: edition.languageTraits.sortLocale,
      communityCounters: {
        countSaved: async (entryId, saved, write) => {
          void entryEvent(saved ? 'favoriteAdded' : 'favoriteRemoved', entryId);
          return communityCounters.countSaved(entryId, saved, write);
        },
      },
    }),
    openCollections({
      rows,
      ownWords,
      userState,
      clock,
      random,
      comparison,
      reservedNames: reservedCollectionNames,
    }),
  ]);
  const badges = await openBadges({
    edition,
    userState,
    xpLog,
    knowledge,
    activeDays,
    analytics,
  });
  const progress = openProgress({
    edition,
    clock,
    activeDays,
    history,
    favorites,
    collections,
    game,
    knowledge,
  });
  const weeklyRecap = createWeeklyRecap({
    edition,
    userState,
    clock,
    history,
    favorites,
    progress,
    activeDays,
    xpLog,
  });
  return { favorites, collections, badges, progress, weeklyRecap };
}
