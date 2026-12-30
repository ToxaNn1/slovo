import {
  CategoriesRail,
  CorrectionTypesRail,
  CuratedCollectionsRail,
  dashboard,
  DashboardHero,
  FeedHeader,
  MoodCheckIn,
  PreviousWords,
  UndoToastProvider,
  useTokens,
} from '@slovo/ui';
import type { DashboardBlock } from '@slovo/core';
import { useRef } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useDashboardScreen } from '@/dashboard/dashboard';
import { useTopOnReturn } from '@/dashboard/top-on-return';
import { useEditionInEffect } from '@/edition/remote-switches';
import { edition, editionStrings } from '@/edition/edition';
import { UpdateOffer } from '@/force-update/update-offer';
import { todayText } from '@/feed/today-text';
import { StatsPillAndSheet } from '@/progress/progress';
import { useStoreReviewOnStreak } from '@/progress/store-review';
import { StreakReturnOffer } from '@/progress/streak-return';

/**
 * The home behind «Стрічка», the Dashboard, which opens the Feed:
 * the header, as the Feed's,
 * over the blocks of the local day, in display order, each with the board's
 * room above it. A Mood's reply comes as a toast. Every return to it shows it from its top.
 */
export default function HomeScreen() {
  // On the fifth Active Day in a row the app may ask for an App Store rating (seo-004).
  useStoreReviewOnStreak();
  return (
    <UndoToastProvider>
      <DashboardBlocks />
    </UndoToastProvider>
  );
}

function DashboardBlocks() {
  const {
    blocks,
    today,
    reveal,
    toCard,
    chooseMood,
    unpickMood,
    openPreviousWord,
    openCorrectionType,
    openCuratedCollection,
    openCuratedCollections,
    openCategories,
    openCategory,
    openCorrectionCategories,
  } = useDashboardScreen();
  const typeGrid = useEditionInEffect().isFeatureEnabled('correctionTypeGrid');
  const { colors } = useTokens();
  const list = useRef<ScrollViewInstance>(null);
  useTopOnReturn(list);
  const inEffect = useEditionInEffect();
  return (
    <SafeAreaView
      testID="dashboard"
      edges={['top']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <ScrollView
        ref={list}
        testID="dashboard-blocks"
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <View style={styles.header}>
          <FeedHeader
            wordmark={edition.displayName}
            today={todayText(today, editionStrings)}
            streak={<StatsPillAndSheet />}
          />
        </View>
        {blocks.map((block) => (
          <View key={block.kind} style={blockStyles[block.kind]}>
            {blockOf(block)}
          </View>
        ))}
      </ScrollView>
      <StreakReturnOffer />
      <UpdateOffer />
    </SafeAreaView>
  );

  function blockOf(block: DashboardBlock) {
    switch (block.kind) {
      case 'wordOfTheDay':
        return (
          <DashboardHero
            hero={block.hero}
            sparks={inEffect.isFeatureEnabled('heroSparks')}
            onReveal={reveal}
            onToCard={toCard}
          />
        );
      case 'mood':
        return <MoodCheckIn block={block} onChoose={chooseMood} onUnpick={unpickMood} />;
      case 'previousWords':
        return <PreviousWords block={block} onOpen={openPreviousWord} />;
      case 'correctionTypes':
        return (
          <CorrectionTypesRail
            tiles={block.tiles}
            grid={
              block.categories.length > 0
                ? {
                    count: typeGrid ? block.tiles.length : block.categories.length,
                    onOpenAll: openCorrectionCategories,
                  }
                : undefined
            }
            onOpen={openCorrectionType}
          />
        );
      case 'categories':
        return (
          <CategoriesRail
            tiles={block.categories.map(({ id, displayName }) => ({ id, name: displayName }))}
            onOpenAll={openCategories}
            onOpen={openCategory}
          />
        );
      case 'curatedCollections':
        return (
          <CuratedCollectionsRail
            cards={block.cards}
            published={block.published}
            onOpenAll={openCuratedCollections}
            onOpen={openCuratedCollection}
          />
        );
    }
  }
}

const { header, side, heroMargin, blockTop, bottom } = dashboard;

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingBottom: bottom },
  header: { paddingTop: header.top, paddingHorizontal: header.side, paddingBottom: header.bottom },
});

/** The room around each block: the hero's margin, and above each other block the board's own. */
const blockStyles = StyleSheet.create({
  wordOfTheDay: { marginHorizontal: heroMargin },
  mood: { paddingTop: blockTop.mood, paddingHorizontal: side },
  previousWords: { paddingTop: blockTop.previousWords, paddingHorizontal: side },
  // A rail runs to the screen's edges and keeps the side room inside.
  categories: { paddingTop: blockTop.categories },
  curatedCollections: { paddingTop: blockTop.curatedCollections },
  correctionTypes: { paddingTop: blockTop.correctionTypes },
} satisfies Record<DashboardBlock['kind'], object>);
