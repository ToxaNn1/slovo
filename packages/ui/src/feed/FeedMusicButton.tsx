import { Pressable, StyleSheet } from 'react-native';

import { Icon } from '../primitives/Icon';
import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { feedMusicButton as drawing, pressedFade } from '../tokens';

/**
 * The note in a Feed's header that silences its music and lets it play again
 * (CONTEXT.md, Feed Music): in the ink while it plays, muted and struck out
 * while it is silent.
 */
export function FeedMusicButton({
  muted,
  label,
  onPress,
}: {
  muted: boolean;
  /** How VoiceOver names what a tap does. */
  label: string;
  onPress: () => void;
}) {
  const { colors } = useTokens();
  const { voice } = useEdition();
  return (
    <Pressable
      testID="feed-music-button"
      accessibilityRole="button"
      accessibilityLabel={label}
      {...voice}
      onPress={onPress}
      // The note takes taps beyond its edge, to the 44 pt touch target.
      hitSlop={drawing.hitSlop}
      style={({ pressed }) => [styles.button, { opacity: pressed ? pressedFade : 1 }]}
    >
      <Icon
        name={muted ? 'musicOff' : 'music'}
        size={drawing.icon}
        color={muted ? colors.muted : colors.ink}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: drawing.side,
    height: drawing.side,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
