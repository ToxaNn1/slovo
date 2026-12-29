import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { Button } from '../primitives/Button';
import { Chip } from '../primitives/Chip';
import { IconButton } from '../primitives/IconButton';
import { roleTextSize, space, typeStyle, vocabularySizeLayout } from '../tokens';

const { bar } = vocabularySizeLayout;

/** A word of a list as the reader sees it, with no Stress: a made-up word has none. */
export interface VocabularySizeListItem {
  readonly key: string;
  readonly text: string;
}

/**
 * A list of the Vocabulary Size Test: ✕ and the bar of 4 lists, «Список 2
 * з 4», the ask and its hint, then its words as chips that turn red when
 * tapped, and «Далі» under them. The words scroll when they must, while «Далі»
 * stays in view at the foot, above `bottomInset`. Each chip carries the test
 * ID `${testID}-word-${key}`.
 */
export function VocabularySizeList({
  items,
  tapped,
  onToggle,
  place,
  total,
  progress,
  progressLabel,
  title,
  hint,
  next,
  close,
  onClose,
  onNext,
  busy = false,
  bottomInset,
  testID,
}: {
  items: readonly VocabularySizeListItem[];
  tapped: ReadonlySet<string>;
  onToggle: (key: string) => void;
  /** The list's place, from 1. */
  place: number;
  total: number;
  /** «Список 2/4» */
  progress: string;
  /** How VoiceOver reads it, «Список 2 з 4». */
  progressLabel: string;
  title: string;
  hint: string;
  next: string;
  /** What VoiceOver reads for ✕, «Закрити тест». */
  close: string;
  onClose: () => void;
  onNext: () => void;
  /** Whether the test is being counted after the last list: «Далі» takes no tap. */
  busy?: boolean;
  bottomInset: number;
  testID: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  return (
    <View testID={testID} style={styles.screen}>
      <View style={styles.top}>
        <IconButton
          icon="close"
          accessibilityLabel={close}
          onPress={onClose}
          testID={`${testID}-close`}
        />
        <View
          style={styles.bar}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {Array.from({ length: total }, (_, index) => (
            <View
              key={index}
              style={[
                styles.segment,
                { backgroundColor: index < place ? colors.accent : colors.silhouette },
              ]}
            />
          ))}
        </View>
      </View>
      {/* Each list starts at its top: a list scrolled to its end leaves the next one there. */}
      <ScrollView
        key={place}
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <Text
          {...roleTextSize('vocabularySizeProgress')}
          accessibilityLabel={progressLabel}
          {...voice}
          style={[typeStyle('vocabularySizeProgress', tokens), { color: colors.accentText }]}
        >
          {progress}
        </Text>
        <Text
          {...roleTextSize('vocabularySizeAsk')}
          {...voice}
          accessibilityRole="header"
          style={[typeStyle('vocabularySizeAsk', tokens), { color: colors.ink }]}
        >
          {title}
        </Text>
        <Text
          {...roleTextSize('hubCardLine')}
          {...voice}
          style={[typeStyle('hubCardLine', tokens), { color: colors.muted }]}
        >
          {hint}
        </Text>
        <View style={styles.chips}>
          {items.map((item) => (
            <Chip
              key={item.key}
              testID={`${testID}-word-${item.key}`}
              label={item.text}
              on={tapped.has(item.key)}
              feature
              onPress={() => {
                onToggle(item.key);
              }}
            />
          ))}
        </View>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: Math.max(bottomInset, space[4]) }]}>
        <Button
          variant="primary"
          label={next}
          busy={busy}
          onPress={onNext}
          testID={`${testID}-next`}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[4],
    paddingHorizontal: space[5],
    paddingTop: space[2],
  },
  bar: { flex: 1, flexDirection: 'row', gap: bar.gap },
  segment: { flex: 1, height: bar.height, transform: [{ skewX: bar.skew }] },
  content: {
    gap: vocabularySizeLayout.blockGap,
    paddingHorizontal: space[5],
    paddingVertical: space[6],
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: vocabularySizeLayout.chipGap,
    paddingTop: space[3],
  },
  footer: { paddingHorizontal: space[5], paddingTop: space[3] },
});
