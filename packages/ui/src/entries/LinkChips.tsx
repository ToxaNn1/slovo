import type { WordChip, WordChipsOnCard } from './word-chips';
import { WordChipTile, wordChipRow } from './WordChipTile';
import { withoutStress } from '@slovo/core';
import { StyleSheet, Text, View } from 'react-native';

import { capitalised } from './capitalised';
import { PressedTile } from '../primitives/PressedTile';
import { useWholeBlock } from '../primitives/WholeLines';
import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { linkChip, space, typeStyle, roleTextSize } from '../tokens';

/** A word on a chip, and what a tap on it does, if anything. */
export interface LinkChipWord {
  readonly text: string;
  readonly onPress?: (() => void) | undefined;
  /** The word as a Word Chip, which turns the card instead. */
  readonly chip?: { readonly chip: WordChip; readonly chips: WordChipsOnCard } | undefined;
}

/**
 * Words in chips that wrap to the next line (boards p1 «Звʼязки», XEntry2 e9
 * «Правило»). A word a tap opens is a raised tile outlined in the line
 * colour, a button that sinks under the finger; any other is flat, with no
 * edge, and plain text to VoiceOver (owner 27.12). VoiceOver reads each word
 * without its Stress mark. Each chip is `<testID>-<word>`, or
 * `<testID>-<index>` with `byIndex`. A chip starts with a capital (owner
 * decision 11) unless `asWritten`, which keeps the content's own case: the
 * Synonyms and antonyms of «Звʼязки».
 */
export function LinkChips({
  testID,
  words,
  byIndex = false,
  asWritten = false,
}: {
  testID: string;
  words: readonly LinkChipWord[];
  byIndex?: boolean;
  asWritten?: boolean;
}) {
  const turns = words.some(({ chip }) => chip !== undefined);
  return (
    <View style={turns ? wordChipRow : styles.chips}>
      {words.map((word, index) => (
        <LinkChip
          key={`${String(index)}-${word.text}`}
          testID={`${testID}-${byIndex ? String(index) : word.text}`}
          word={word}
          asWritten={asWritten}
        />
      ))}
    </View>
  );
}

/** One chip, shown whole or not at all where its tab is clamped. */
function LinkChip({
  testID,
  word: { text, onPress, chip },
  asWritten,
}: {
  testID: string;
  word: LinkChipWord;
  asWritten: boolean;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const block = useWholeBlock();
  const label = withoutStress(text);
  const shown = (
    <Text
      {...roleTextSize('linkChip')}
      style={[typeStyle('linkChip', tokens), { color: colors.ink }]}
    >
      {asWritten ? text : capitalised(text, voice.accessibilityLanguage)}
    </Text>
  );
  if (chip !== undefined)
    return (
      <View {...block} style={styles.wordChip}>
        <WordChipTile {...chip} testID={testID} text={text} label={label} />
      </View>
    );
  if (onPress === undefined)
    return (
      <View
        {...block}
        testID={testID}
        accessible
        accessibilityLabel={label}
        {...voice}
        style={[
          styles.chip,
          // A border of its own colour keeps it as tall as a raised chip's face beside it.
          { backgroundColor: colors.surfaceSunken, borderColor: colors.surfaceSunken },
        ]}
      >
        {shown}
      </View>
    );
  return (
    <View {...block}>
      <PressedTile
        testID={testID}
        depth="key"
        radius={linkChip.radius}
        accessibilityLabel={label}
        // A short chip grows to a full touch target, up to the chips around it.
        hitSlop={CHIP_SLOP}
        onPress={onPress}
        faceStyle={[styles.chip, { borderColor: colors.line }]}
      >
        {shown}
      </PressedTile>
    </View>
  );
}

/** Half the gap between chips on every side, so no two chips' tap areas overlap. */
const CHIP_SLOP = { top: space[1], bottom: space[1], left: space[1], right: space[1] };

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: space[2] },
  wordChip: { maxWidth: '100%' },
  chip: {
    paddingHorizontal: linkChip.padding.horizontal,
    paddingVertical: linkChip.padding.vertical,
    borderRadius: linkChip.radius,
    borderWidth: 1,
  },
});
