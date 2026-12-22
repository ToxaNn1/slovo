import type { CorrectionType } from '@slovo/contracts';
import type { DashboardBlock, LandingAsked, LocalDate } from '@slovo/core';
import { useIsFocused, useRouter } from 'expo-router';
import { useEffect, useSyncExternalStore } from 'react';

import { useComposition } from '../composition';
import { useOpenCuratedCollection } from './curated-collection';
import { editionStrings } from '../edition/edition';
import { keep } from '../keep';
import { useSubscribed } from '../opening';
import { useShell } from '../shell-value';
import { useOpenScreen } from '../use-open-screen';
import { useOpenEntry } from '../entry-ahead';

/** What the Dashboard screen draws and does. */
export interface DashboardScreen {
  /** The blocks of the local day, in display order. */
  readonly blocks: readonly DashboardBlock[];
  /** «Розкрити»: reveals the hero in place and makes the Word of the Day Seen. */
  readonly reveal: () => void;
  /** «До картки →»: opens the Feed on the Word of the Day card. */
  readonly toCard: () => void;
  /** Today, the Feed's local day, which turns at midnight with the app open. */
  readonly today: LocalDate;
  /** A Mood tile: chooses today's Mood, or changes it. */
  readonly chooseMood: (moodId: string) => void;
  /** A second tap on the chosen Mood's tile: unpicks today's Mood. */
  readonly unpickMood: () => void;
  /** A row of «Попередні слова»: opens its Entry card as Search does, making nothing Seen. */
  readonly openPreviousWord: (entryId: string) => void;
  /** A tile of the Correction Types rail: opens its type's screen. */
  readonly openCorrectionType: (type: CorrectionType) => void;
  /** A card of the Curated Collections rail: marks the collection opened, so «Нова» goes. */
  readonly openCuratedCollection: (collectionId: string) => void;
  /** The Curated Collections rail's header: opens the grid of them all. */
  readonly openCuratedCollections: () => void;
  /** The Categories rail's header: opens the grid of them all, k1. */
  readonly openCategories: () => void;
  /** A tile of the Categories rail or of k1: opens its Category's screen. */
  readonly openCategory: (categoryId: string) => void;
  /** The Correction Types rail's header: opens the grid of the Categories of Corrections, k2. */
  readonly openCorrectionCategories: () => void;
}

const previousWordsTitle = editionStrings.dashboard.previousWords.title;

/** The last ask the Dashboard opened the Feed for, kept across its mounts so each ask opens it once. */
let feedOpenedFor: LandingAsked | undefined;

/**
 * The Dashboard's blocks and actions. A landing on the Word of the Day card,
 * asked by «До картки →» or by the «Слово дня» App Intent at launch, opens
 * the Feed over the Dashboard, where the Feed lands it; while the app runs
 * the intent's link opens the Feed itself, and the Dashboard leaves it. Each ask opens the
 * Feed once: it keeps waiting there for the card, such as on a cold start, so
 * a return to the Dashboard while the Feed lacks the card stays on it.
 */
export function useDashboardScreen(): DashboardScreen {
  const { dashboard, feed, mood } = useComposition();
  const openCuratedCollection = useOpenCuratedCollection();
  const blocks = useSubscribed(dashboard, (source) => source.blocks);
  const today = useSubscribed(feed, (source) => source.today);
  const openScreen = useOpenScreen();
  const openEntryScreen = useOpenEntry();
  const router = useRouter();
  const focused = useIsFocused();
  const { composition: compositionOpening, readerPlace } = useShell();
  const { landing } = readerPlace;
  const asked = useSyncExternalStore(landing.subscribe, landing.asked);
  useEffect(() => {
    if (!focused || asked?.feedOpener !== 'dashboard' || asked === feedOpenedFor) return;
    feedOpenedFor = asked;
    // The Feed is a tab, as its own tab press opens it: a tap held by the screen opener
    // would spend the ask and open nothing. Navigating to a tab twice lands on it once.
    router.navigate('/feed');
  }, [focused, asked, router]);
  return {
    blocks,
    today,
    reveal: () => {
      // A reopen in flight, as after a sync or a Patch at launch, read the Word of the Day
      // unseen before the tap: the reveal runs in the composition it opens.
      void keep(
        'the reveal of the Word of the Day',
        compositionOpening.latest().then((open) => open.dashboard.reveal()),
      );
    },
    toCard: () => {
      landing.ask('dashboard');
    },
    chooseMood: (moodId) => {
      void keep("today's Mood", mood.choose(moodId));
    },
    unpickMood: () => {
      void keep("the unpick of today's Mood", mood.unpick());
    },
    openPreviousWord: (entryId) => {
      openEntryScreen(entryId, `/word/${entryId}?back=${encodeURIComponent(previousWordsTitle)}`);
    },
    openCorrectionType: (type) => {
      openScreen(`/correction-type/${type}`);
    },
    openCuratedCollection,
    openCuratedCollections: () => {
      openScreen('/curated-collections');
    },
    openCategories: () => {
      openScreen('/categories');
    },
    openCategory: (categoryId) => {
      openScreen(`/category/${categoryId}`);
    },
    openCorrectionCategories: () => {
      openScreen('/correction-categories');
    },
  };
}
