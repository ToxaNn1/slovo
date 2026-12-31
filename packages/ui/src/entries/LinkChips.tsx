import type { WordChip, WordChipsOnCard } from './word-chips';
import { WordChipLine } from './WordChipLine';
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
 * Synonyms and antonyms of «Звʼязки». As a `line` the words are one quiet line
 * with no plates (`WordChipLine`), which only Word Chips and plain words take.
 */
export function LinkChips({
  testID,
  words,
  byIndex = false,
  asWritten = false,
  line = false,
}: {
  testID: string;
  words: readonly LinkChipWord[];
  byIndex?: boolean;
  asWritten?: boolean;
  line?: boolean;
}) {
  const { voice } = useEdition();
  const shown = words.map((word, index) => ({
    word,
    testID: `${testID}-${byIndex ? String(index) : word.text}`,
    text: asWritten ? word.text : capitalised(word.text, voice.accessibilityLanguage),
    label: withoutStress(word.text),
  }));
  if (line)
    return (
      <WordChipLine
        look="words"
        words={shown.map(({ word, ...rest }) => ({ ...rest, chip: word.chip }))}
      />
    );
  const turns = words.some(({ chip }) => chip !== undefined);
  return (
    <View style={turns ? wordChipRow : styles.chips}>
      {shown.map((one, index) => (
        <LinkChip key={`${String(index)}-${one.word.text}`} {...one} />
      ))}
    </View>
  );
}

/** One chip, shown whole or not at all where its tab is clamped. */
function LinkChip({
  testID,
  word: { text: written, onPress, chip },
  text,
  label,
}: {
  testID: string;
  word: LinkChipWord;
  /** The word as the chip shows it, and as VoiceOver reads it. */
  text: string;
  label: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const block = useWholeBlock();
  const shown = (
    <Text
      {...roleTextSize('linkChip')}
      style={[typeStyle('linkChip', tokens), { color: colors.ink }]}
    >
      {text}
    </Text>
  );
  if (chip !== undefined)
    return (
      <View {...block} style={styles.wordChip}>
        <WordChipTile {...chip} testID={testID} text={written} label={label} />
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
