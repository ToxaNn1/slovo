import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Polygon } from 'react-native-svg';

import { useCalmLook } from '../entries/calm-look';
import { useEdition } from '../providers/EditionProvider';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import { calmLook, feedHeader, space, splashMotion, typeStyle, roleTextSize } from '../tokens';

/**
 * The Feed's and the Dashboard's header: the mark alone (the splash's red
 * wedge with the cream S, no name beside it, owner 07.12) at the start, today
 * and the Streak pill (`streak`) at the end. VoiceOver reads the app's name
 * (`wordmark`) as the screen's header. Given `onLogo`, the logo is also a button VoiceOver reads by its label: the
 * Feed's leads to the Dashboard, the Dashboard's plays the daily
 * splash. Over a Feed Background the mark is smaller and today is not told.
 */
export function FeedHeader({
  wordmark,
  today,
  streak,
  onLogo,
}: {
  wordmark: string;
  today: string;
  streak: ReactNode;
  /** What a tap on the logo does, and how VoiceOver names it; none, a plain header. */
  onLogo?: { label: string; onPress: () => void } | undefined;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  // The S is cream in both Themes: the light Theme's background.
  const cream = useSchemeColors('light').background;
  const calm = useCalmLook();
  const side = calm ? calmLook.logo : feedHeader.mark;
  const mark = (
    <Svg width={side} height={side} viewBox="0 0 100 100" accessible={false}>
      <Polygon points={splashMotion.wedge.points} fill={colors.accent} />
      <Path
        d={splashMotion.s.path}
        fill="none"
        stroke={cream}
        strokeWidth={splashMotion.s.stroke}
      />
    </Svg>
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
            // The mark is smaller than a touch target; the tap area grows to it.
            hitSlop={space[2]}
            style={styles.logo}
          >
            {mark}
          </Pressable>
        </View>
      )}
      <View style={styles.end}>
        {!calm && (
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
        )}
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
  logo: { flexShrink: 0 },
  end: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: feedHeader.endGap,
    flexShrink: 1,
  },
  today: { flexShrink: 1 },
});
