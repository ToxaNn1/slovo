import { StyleSheet, Text, View } from 'react-native';

import { fill as fillIn, useEdition } from '../providers/EditionProvider';
import { useWholeBlock } from '../primitives/WholeLines';
import { useTokens } from '../providers/TokensProvider';
import { space, typeStyle, wordCardControls, roleTextSize } from '../tokens';
import { capitalised } from './capitalised';
import { useOnPanel } from './on-panel';

/**
 * The chip naming an Entry's Category on its card, filled where the chips of
 * the Correction Type and register are outlined. VoiceOver reads it as the
 * Category, in the Edition's language. On a panel it is cream.
 * Clamped content shows it whole or not at all, never a sliver of its box.
 */
export function CategoryChip({ testID, name }: { testID: string; name: string }) {
  const tokens = useTokens();
  const { colors, radii } = tokens;
  const { voice, strings } = useEdition();
  const onPanel = useOnPanel();
  const fill = onPanel ? colors.panelButton : colors.surfaceSunken;
  const whole = useWholeBlock();
  return (
    <View
      {...whole}
      testID={testID}
      accessible
      accessibilityLabel={fillIn(strings.wordCard.category, { category: name })}
      {...voice}
      style={[styles.chip, { backgroundColor: fill, borderRadius: radii.chip }]}
    >
      <Text
        {...roleTextSize('categoryChip')}
        numberOfLines={1}
        adjustsFontSizeToFit
        style={[
          typeStyle('categoryChip', tokens),
          { color: onPanel ? colors.onPanelButton : colors.ink },
        ]}
      >
        {capitalised(name, voice.accessibilityLanguage)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    alignSelf: 'flex-start',
    flexShrink: 1,
    paddingHorizontal: space[3],
    paddingVertical: wordCardControls.chipPaddingVertical,
  },
});
