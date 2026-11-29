import { StyleSheet, Text, View } from 'react-native';

import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { fontScaleCap, typeStyle } from '../tokens';

/**
 * A block's title on the Dashboard, from the board: the title in ink at the
 * start, read by VoiceOver as a header, and a muted note or count at the
 * end, on one baseline. The title keeps whole words: at the largest text
 * sizes it is capped and shrinks to its widest word rather than break one.
 */
export function BlockTitle({
  title,
  note,
  testID,
}: {
  title: string;
  note?: string | undefined;
  testID?: string | undefined;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  return (
    <View testID={testID} style={styles.row}>
      <View style={styles.title}>
        <WholeWordsText
          {...voice}
          accessibilityRole="header"
          maxFontSizeMultiplier={fontScaleCap.number}
          text={title}
          typeRole="blockTitle"
          style={[typeStyle('blockTitle', tokens), { color: colors.ink }]}
        />
      </View>
      {note !== undefined && (
        <Text
          {...voice}
          numberOfLines={1}
          maxFontSizeMultiplier={fontScaleCap.number}
          style={[typeStyle('blockNote', tokens), { color: colors.muted }]}
        >
          {note}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  title: { flex: 1 },
});
