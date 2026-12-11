import type { CompositionSession } from './composition-parts';
import { openCorrectionTypes, type CorrectionTypes } from './dashboard/correction-types';
import { openCuratedCollections, type CuratedCollections } from './dashboard/curated-collections';
import { openDashboard, type Dashboard } from './dashboard/dashboard';
import type { Entries } from './entries/entries';
import type { Cycle } from './feed/cycle';
import type { Feed } from './feed/feed';
import type { WordOfTheDay } from './feed/word-of-the-day';
import type { Knowledge } from './knowledge/knowledge';
import type { HiddenEntries } from './mix/hidden-entries';
import type { MoodCheckIns } from './mood/mood';
import type { ContentReadPort } from './ports';
import type { Collections } from './saved/collections';
import type { WordOfTheDayArchive } from './saved/word-of-the-day-archive';

/** The Dashboard and the rails it shows: the Correction Types and the Curated Collections. */
export interface DashboardParts {
  readonly correctionTypes: CorrectionTypes;
  readonly curatedCollections: CuratedCollections;
  readonly dashboard: Dashboard;
}

/**
 * Opens the Correction Types, the Curated Collections and then the Dashboard
 * over them. Open it once the day is turned to, so its hero is today's Word
 * of the Day.
 */
export async function openDashboardParts({
  session: {
    edition,
    userState,
    clock,
    subjects: { seen, dayTurned, eligibility },
  },
  content,
  entries,
  cycle,
  wordOfTheDay,
  feed,
  mood,
  archive,
  collections,
  hiddenEntries,
  knowledge,
}: {
  session: CompositionSession;
  content: ContentReadPort;
  entries: Entries;
  cycle: Cycle;
  wordOfTheDay: WordOfTheDay;
  feed: Feed;
  mood: MoodCheckIns;
  archive: WordOfTheDayArchive;
  collections: Collections;
  hiddenEntries: HiddenEntries;
  knowledge: Knowledge;
}): Promise<DashboardParts> {
  const correctionTypes = await openCorrectionTypes({
    edition,
    entries,
    userState,
    seen,
    hiddenEntries,
  });
  const curatedCollections = await openCuratedCollections({
    edition,
    content,
    userState,
    clock,
    dayTurned,
    entries,
    collections,
    hiddenEntries,
    knowledge,
  });
  const dashboard = await openDashboard({
    edition,
    entries,
    cycle,
    wordOfTheDay,
    feed,
    mood,
    archive,
    clock,
    correctionTypes,
    curatedCollections,
    seen,
    dayTurned,
    eligibility,
  });
  return { correctionTypes, curatedCollections, dashboard };
}
