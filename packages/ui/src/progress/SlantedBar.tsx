import { StyleSheet, View } from 'react-native';

import { useRaised } from './raised';
import { useTokens } from '../providers/TokensProvider';
import { profileCard, profileCards, profileScreen } from '../tokens';

/** A slanted bar filled in the accent by `fraction`; VoiceOver skips it, as the words beside it say it. */
export function SlantedBar({ fraction, testID }: { fraction: number; testID?: string }) {
  const { colors } = useTokens();
  const raised = useRaised();
  return (
    <View testID={testID} accessible={false} style={[styles.bar, { backgroundColor: raised }]}>
      <View style={{ flex: fraction, backgroundColor: colors.accent }} />
      <View style={{ flex: 1 - fraction }} />
    </View>
  );
}

/** The Level's row of slanted segments, as many filled as tenths of the way are done. */
export function SlantedSegments({ fraction, testID }: { fraction: number; testID?: string }) {
  const { colors } = useTokens();
  const raised = useRaised();
  const { count } = profileCard.segments;
  const filled = Math.floor(fraction * count);
  return (
    <View testID={testID} accessible={false} style={styles.segments}>
      {Array.from({ length: count }, (_, index) => (
        <View
          key={index}
          style={[styles.segment, { backgroundColor: index < filled ? colors.accent : raised }]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    height: profileCards.bar,
    overflow: 'hidden',
    transform: [{ skewX: profileScreen.barSkew }],
  },
  segments: { flexDirection: 'row', gap: profileCard.segments.gap },
  segment: {
    flex: 1,
    height: profileCard.segments.height,
    transform: [{ skewX: profileScreen.barSkew }],
  },
});
