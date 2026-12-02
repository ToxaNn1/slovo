import { StyleSheet, View } from 'react-native';

import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { fontScaleCap, space, streakPill, typeStyle } from '../tokens';
import { DigitText } from '../primitives/DigitText';

/**
 * The XP earned in all on a sunken pill beside the Games screen's title, from
 * the design, such as «45 XP»; VoiceOver reads its own label, such as
 * «Усього XP: 45». It takes no tap.
 */
export function XpPill({ text, label, testID }: { text: string; label: string; testID?: string }) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel={label}
      {...voice}
      style={[styles.pill, { backgroundColor: colors.surfaceSunken }]}
    >
      <DigitText
        maxFontSizeMultiplier={fontScaleCap.number}
        style={[typeStyle('xpPill', tokens), { color: colors.ink }]}
      >
        {text}
      </DigitText>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    height: streakPill.height,
    borderRadius: streakPill.radius,
    paddingHorizontal: space[3],
    justifyContent: 'center',
  },
});
