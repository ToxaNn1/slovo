import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Polygon } from 'react-native-svg';

import { Wedge } from '../primitives/Wedge';
import { useEdition } from '../providers/EditionProvider';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import {
  dashboard,
  feedHeader,
  space,
  splashMotion,
  typeStyle,
  wedges,
  roleTextSize,
} from '../tokens';

/**
 * The Feed's header, from the design: the mark (the splash's red wedge with
 * the cream S) and the app's name
 * (`wordmark`, the Latin one, not the splash's) at the
 * start, today and the Streak pill (`streak`) at the end. VoiceOver reads the
 * wordmark as the screen's header. The Dashboard's header (`logo` `plate`)
 * sets the name in the background colour on a slanted ink plate instead.
 * Given `onLogo`, the logo is also a button VoiceOver reads by its label: the
 * Feed's leads to the Dashboard, the Dashboard's plays the daily
 * splash.
 */
export function FeedHeader({
  wordmark,
  today,
  streak,
  logo = 'wedge',
  onLogo,
}: {
  wordmark: string;
  today: string;
  streak: ReactNode;
  /** The mark before the name, as the Feed's, or the ink plate under it, as the Dashboard's. */
  logo?: 'wedge' | 'plate';
  /** What a tap on the logo does, and how VoiceOver names it; none, a plain header. */
  onLogo?: { label: string; onPress: () => void } | undefined;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  // The S is cream in both Themes: the light Theme's background.
  const cream = useSchemeColors('light').background;
  const mark =
    logo === 'wedge' ? (
      <>
        <Svg
          width={feedHeader.mark}
          height={feedHeader.mark}
          viewBox="0 0 100 100"
          accessible={false}
        >
          <Polygon points={splashMotion.wedge.points} fill={colors.accent} />
          <Path
            d={splashMotion.s.path}
            fill="none"
            stroke={cream}
            strokeWidth={splashMotion.s.stroke}
          />
        </Svg>
        <Text {...roleTextSize('logo')} style={[typeStyle('logo', tokens), { color: colors.ink }]}>
          {wordmark}
        </Text>
      </>
    ) : (
      <View style={styles.plate}>
        <View style={StyleSheet.absoluteFill}>
          <Wedge points={wedges.logoPlate} color={colors.ink} width="100%" height="100%" />
        </View>
        <Text
          {...roleTextSize('plateLogo')}
          style={[typeStyle('plateLogo', tokens), { color: colors.background }]}
        >
          {wordmark}
        </Text>
      </View>
    );
  return (
    <View style={styles.row}>
      {onLogo === undefined ? (
        <View
          testID="feed-logo"
          accessible
          accessibilityRole="header"
          accessibilityLabel={wordmark}
          style={styles.logo}
        >
          {mark}
        </View>
      ) : (
        <View>
          {/* The title stays a heading apart from the button over the same mark. */}
          <View
            accessible
            accessibilityRole="header"
            accessibilityLabel={wordmark}
            pointerEvents="none"
            style={StyleSheet.absoluteFill}
          />
          <Pressable
            testID="feed-logo"
            accessibilityRole="button"
            accessibilityLabel={onLogo.label}
            {...voice}
            onPress={onLogo.onPress}
            // The wordmark is shorter than a touch target; the tap area grows to it.
            hitSlop={space[2]}
            style={styles.logo}
          >
            {mark}
          </Pressable>
        </View>
      )}
      <View style={styles.end}>
        <Text
          {...roleTextSize('headerDate')}
          testID="feed-today"
          // At the largest text sizes the date shrinks, so the wordmark keeps its gap and the
          // streak badge stays inside the screen.
          numberOfLines={1}
          adjustsFontSizeToFit
          style={[typeStyle('headerDate', tokens), styles.today, { color: colors.muted }]}
        >
          {today}
        </Text>
        {streak}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: feedHeader.endGap,
  },
  logo: { flexDirection: 'row', alignItems: 'center', gap: feedHeader.logoGap, flexShrink: 0 },
  plate: {
    paddingTop: dashboard.logoPlate.top,
    paddingRight: dashboard.logoPlate.right,
    paddingBottom: dashboard.logoPlate.bottom,
    paddingLeft: dashboard.logoPlate.left,
  },
  end: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: feedHeader.endGap,
    flexShrink: 1,
  },
  today: { flexShrink: 1 },
});
