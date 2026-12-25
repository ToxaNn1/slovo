import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { Button } from '../primitives/Button';
import { roleTextSize, space, typeStyle, vocabularySizeLayout } from '../tokens';

/**
 * The Vocabulary Size Test's end when nothing can be told from the taps: it
 * says so with no number, and offers the test again over «Готово».
 */
export function VocabularySizeUnclear({
  title,
  line,
  again,
  done,
  onAgain,
  onDone,
  bottomInset,
  testID,
}: {
  title: string;
  line: string;
  again: string;
  done: string;
  onAgain: () => void;
  onDone: () => void;
  bottomInset: number;
  testID: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  return (
    <View testID={testID} style={styles.screen}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <Text
          {...roleTextSize('vocabularySizeLead')}
          {...voice}
          accessibilityRole="header"
          style={[typeStyle('vocabularySizeLead', tokens), { color: colors.ink }]}
        >
          {title}
        </Text>
        <Text
          {...roleTextSize('hubCardLine')}
          {...voice}
          style={[typeStyle('hubCardLine', tokens), { color: colors.muted }]}
        >
          {line}
        </Text>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: Math.max(bottomInset, space[4]) }]}>
        <Button variant="neutral" label={done} onPress={onDone} testID={`${testID}-done`} />
        <Button variant="primary" label={again} onPress={onAgain} testID={`${testID}-again`} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    gap: vocabularySizeLayout.result.gap,
    paddingHorizontal: space[5],
    paddingVertical: space[6],
  },
  footer: { paddingHorizontal: space[5], paddingTop: space[3], gap: space[3] },
});
