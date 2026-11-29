import {
  BackHeader,
  BadgeFamilies,
  BadgeGrid,
  fill,
  space,
  fontScaleCap,
  typeStyle,
  useEdition,
  useTokens,
} from '@slovo/ui';
import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useComposition } from '../composition';
import { conditionOf, useBadgeOpening, useBadgeStatus } from './badge-opening';
import { edition, editionStrings } from '../edition/edition';
import { useEditionInEffect } from '../edition/remote-switches';
import { useSubscribed } from '../opening';
import { useShown } from '../shown-in-effect';

const strings = editionStrings.settings.badges;

/**
 * The Badge families overview, while its Feature Switch is on, then every
 * Badge of the Edition as a card, by the Edition's Badge families, under how
 * many of all are earned (left out with «Без лічильників»); each card shows its name, its condition and its
 * status, «Отримано» or «Ще ні · N%». A tap opens it
 * (`useBadgeOpening`).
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
          <BadgeFamilies families={edition.badgeFamilies} badges={badges} inset={space[4]} />
        </View>
      )}
      <BadgeGrid
        families={edition.badgeFamilies}
        badges={badges}
        size="screen"
        counts={shown.badgeCounts}
        statusOf={statusOf}
        conditionOf={conditionOf}
        onPress={onPress}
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
  return (
    <Text
      {...voice}
      testID="badges-count"
      numberOfLines={1}
      // Beside the title it stops growing at 1.3×, so the title keeps the room for whole words.
      maxFontSizeMultiplier={fontScaleCap.number}
      style={[typeStyle('progressCount', tokens), styles.count, { color: tokens.colors.muted }]}
    >
      {fill(strings.earnedOf, {
        earned: String(badges.filter(({ earned }) => earned).length),
        total: String(badges.length),
      })}
    </Text>
  );
}

/** Settings › Відзнаки (ADR 0066), as `XBadges`: the Badge families, then the Badges' cards by family. */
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
            titleRole="settingsSubTitle"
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
    alignItems: 'flex-end',
    gap: space[3],
    paddingHorizontal: space[4],
    paddingTop: space[2],
    paddingBottom: space[2],
  },
  title: { flex: 1, minWidth: 0 },
  content: { paddingHorizontal: space[4], paddingBottom: space[8] },
  section: { gap: space[3], paddingTop: space[2], paddingBottom: space[2] },
  families: { paddingBottom: space[6] },
  // On the title's line, as the Mix's count sits (my-mix-screen).
  count: { flexShrink: 0, paddingBottom: space[1] },
});
