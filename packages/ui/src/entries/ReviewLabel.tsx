import { StyleSheet, Text, View } from 'react-native';

import { useEdition } from '../providers/EditionProvider';
import { badgePadding, typeStyle, roleTextSize } from '../tokens';
import { useTokens } from '../providers/TokensProvider';
import { usePlateLine } from './KickerRow';
import { useOnAccent } from './on-accent';

/**
 * The outlined accent label on a card the Feed brought back for Review, such
 * as "Повторення", drawn in capitals at the top of the card, in `onAccent` on
 * the red ground. VoiceOver reads the label as written. Beside the corner tiles it never breaks its word: with
 * no room for one line it drops under them (`KickerRow`).
 */
export function ReviewLabel() {
  const tokens = useTokens();
  const { colors, radii } = tokens;
  const { strings, voice } = useEdition();
  const line = usePlateLine();
  const onAccent = useOnAccent();
  const label = strings.knowledge.review;
  return (
    <View
      testID="review-label"
      accessible
      accessibilityLabel={label}
      {...voice}
      style={[
        styles.label,
        { borderColor: onAccent ? colors.onAccent : colors.accent, borderRadius: radii.chip },
      ]}
    >
      <Text
        {...roleTextSize('reviewTag')}
        {...line}
        style={[
          typeStyle('reviewTag', tokens),
          { color: onAccent ? colors.onAccent : colors.accentText },
        ]}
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
