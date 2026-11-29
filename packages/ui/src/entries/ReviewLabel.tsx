import { StyleSheet, Text, View } from 'react-native';

import { useEdition } from '../providers/EditionProvider';
import { badgePadding, fontScaleCap, typeStyle } from '../tokens';
import { useTokens } from '../providers/TokensProvider';

/**
 * The outlined accent label on a card the Feed brought back for Review, such
 * as "Повторення", drawn in capitals at the top of the card. VoiceOver reads
 * the label as written.
 */
export function ReviewLabel() {
  const tokens = useTokens();
  const { colors, radii } = tokens;
  const { strings, voice } = useEdition();
  const label = strings.knowledge.review;
  return (
    <View
      testID="review-label"
      accessible
      accessibilityLabel={label}
      {...voice}
      style={[styles.label, { borderColor: colors.accent, borderRadius: radii.chip }]}
    >
      <Text
        maxFontSizeMultiplier={fontScaleCap.number}
        style={[typeStyle('reviewTag', tokens), { color: colors.accentText }]}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  label: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    paddingHorizontal: badgePadding.horizontal,
    paddingVertical: badgePadding.vertical,
  },
});
