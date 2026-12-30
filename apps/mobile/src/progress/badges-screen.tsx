import {
  BackHeader,
  BadgeFamilies,
  BadgeGrid,
  fill,
  space,
  roleTextSize,
  typeStyle,
  useEdition,
  useTokens,
} from '@slovo/ui';
import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useComposition } from '../composition';
import { listedBadges, useBadgeOpening, useBadgeStatus } from './badge-opening';
import { edition, editionStrings } from '../edition/edition';
import { useEditionInEffect } from '../edition/remote-switches';
import { useSubscribed } from '../opening';
import { useShown } from '../shown-in-effect';

const strings = editionStrings.settings.badges;

/**
 * The Badge families overview, while its Feature Switch is on, then every
 * Badge of the Edition by family (`Uall`), over its name and its status: its
 * day, «12 з 30» or «Закрита». A tap opens it (`useBadgeOpening`), and its
 * sheet shows what its condition asks and how far it has come.
 */
function Badges() {
  const badges = useSubscribed(useComposition().badges, ({ state }) => state);
  const { statusOf } = useBadgeStatus();
  const { onPress, opening } = useBadgeOpening();
  const familiesShown = useEditionInEffect().isFeatureEnabled('badgeFamiliesOverview');
  const shown = useShown();

  return (
    <>
      {familiesShown && (
        <View style={styles.families}>
          <BadgeFamilies families={edition.badgeFamilies} badges={badges} inset={space[5]} />
        </View>
      )}
      <BadgeGrid
        families={edition.badgeFamilies}
        badges={listedBadges(badges)}
        size="screen"
        counts={shown.badgeCounts}
        statusOf={statusOf}
        onPress={(badge) => {
          // The sheet draws the Badge's own progress, whichever comes first in the list.
          onPress(badges.find(({ id }) => id === badge.id) ?? badge);
        }}
      />
      {opening}
    </>
  );
}

/**
 * How many Badges are earned, «3 з 21», beside the screen's title as the Mix
 * keeps its count, not alone over the cards (app pass 29.11); none under «Без лічильників».
 */
function BadgesCount() {
  const tokens = useTokens();
  const { voice } = useEdition();
  const badges = useSubscribed(useComposition().badges, ({ state }) => state);
  const shown = useShown();
  if (!shown.badgeCounts) return null;
  const [before, after] = strings.earnedOf.split('{earned}');
  return (
    <Text
      {...voice}
      testID="badges-count"
      numberOfLines={1}
      // Beside the title it stops growing at 1.3×, so the title keeps the room for whole words.
      {...roleTextSize('badgesTotal')}
      style={[typeStyle('badgesTotal', tokens), styles.count, { color: tokens.colors.muted }]}
    >
      {before}
      <Text
        {...roleTextSize('badgesEarned')}
        style={[typeStyle('badgesEarned', tokens), { color: tokens.colors.ink }]}
      >
        {badges.filter(({ earned }) => earned).length}
      </Text>
      {fill(after ?? '', { total: String(badges.length) })}
    </Text>
  );
}

/** Settings › Відзнаки (ADR 0066), as `Uall`: the Badges by family. */
export function BadgesScreen() {
  const { colors } = useTokens();
  const router = useRouter();

  return (
    <SafeAreaView
      testID="badges"
      edges={['top']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <View style={styles.bar}>
        <View style={styles.title}>
          <BackHeader
            titleRole="badgesTitle"
            title={strings.title}
            back={{
              label: editionStrings.settings.title,
              testID: 'badges-back',
              onPress: () => {
                router.back();
              },
            }}
          />
        </View>
        <BadgesCount />
      </View>
      <ScrollView
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        testID="badges-scroll"
        contentContainerStyle={styles.content}
      >
        <Badges />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  // The back header stays above the list, so the list scrolls under it, not the header under the status bar.
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    paddingHorizontal: space[5],
    paddingTop: space[2],
    paddingBottom: space[2],
  },
  title: { flex: 1, minWidth: 0 },
  content: { paddingTop: space[4], paddingHorizontal: space[5], paddingBottom: space[8] },
  families: { paddingBottom: space[6] },
  // On the title's line, as the Mix's count sits (my-mix-screen).
  count: { flexShrink: 0 },
});
