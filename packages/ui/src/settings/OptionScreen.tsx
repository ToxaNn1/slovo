import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { BackHeader } from '../primitives/BackHeader';
import { ChoiceMark } from '../primitives/ChoiceMark';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { useEdition } from '../providers/EditionProvider';
import { useLemmaSize, useWordTextSizes } from '../providers/FontSizeProvider';
import { useTokens } from '../providers/TokensProvider';
import {
  minTouchTarget,
  optionScreenDrawing as drawing,
  space,
  typeStyle,
  roleTextSize,
} from '../tokens';
import { SettingsGroup } from './SettingsRows';

/** An option of an option screen: its value, the label its row shows, and the row's test id. */
export interface OptionScreenOption<T extends string> {
  value: T;
  label: string;
  /** A muted line under the label, such as whose music it is. */
  line?: string | undefined;
  testID?: string | undefined;
}

/**
 * A screen a Settings row opens to choose one option (board 11: 85 «Ціль
 * дня», the font screen): the back tile and the title, the line under it,
 * with a `sample` a card with a large sample of the chosen option and the line that explains
 * it, then the options in one list, the chosen one marked. A tap on an option
 * asks `onSelect` with its value; the caller changes the sample and the line.
 * The explaining line drops under a sample too wide to leave it room.
 */
export function OptionScreen<T extends string>({
  title,
  subtitle,
  back,
  sample,
  options,
  selected,
  onSelect,
  testID,
  footer,
}: {
  title: string;
  subtitle: string;
  back: { label: string; onPress: () => void; testID?: string };
  /** The chosen option drawn large, and the line that explains it. */
  sample?: { readonly drawing: ReactNode; readonly explanation: string };
  options: readonly OptionScreenOption<T>[];
  selected: T;
  onSelect: (value: T) => void;
  testID?: string | undefined;
  /** What stands under the options, such as the licence of the music. */
  footer?: ReactNode;
}) {
  const tokens = useTokens();
  const { colors, radii } = tokens;
  const { voice } = useEdition();
  return (
    // The back header stays above the list, so the list scrolls under it, not the header under the status bar.
    <View testID={testID} style={styles.screen}>
      <View style={styles.bar}>
        <BackHeader titleRole="settingsSubTitle" title={title} back={back} />
      </View>
      <ScrollView
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        testID={testID === undefined ? undefined : `${testID}-list`}
        contentContainerStyle={styles.content}
      >
        <Text
          {...roleTextSize('sub')}
          {...voice}
          style={[typeStyle('sub', tokens), { color: colors.muted }]}
        >
          {subtitle}
        </Text>
        {sample !== undefined && (
          <View
            testID={testID === undefined ? undefined : `${testID}-sample`}
            style={[
              styles.card,
              { backgroundColor: colors.surfaceSunken, borderRadius: radii.card },
            ]}
          >
            {sample.drawing}
            <Text
              {...roleTextSize('sub')}
              {...voice}
              testID={testID === undefined ? undefined : `${testID}-explanation`}
              style={[styles.explanation, typeStyle('sub', tokens), { color: colors.muted }]}
            >
              {sample.explanation}
            </Text>
          </View>
        )}
        <SettingsGroup>
          {options.map((option) => (
            <Option
              key={option.value}
              label={option.label}
              line={option.line}
              on={option.value === selected}
              testID={option.testID}
              onPress={() => {
                onSelect(option.value);
              }}
            />
          ))}
        </SettingsGroup>
        {footer}
      </ScrollView>
    </View>
  );
}

/** The large sample of an option screen drawn as a number in the accent, such as the Daily Goal's «25». */
export function OptionSampleNumber({ value }: { value: string }) {
  const tokens = useTokens();
  return (
    <Text
      {...roleTextSize('optionSample')}
      style={[typeStyle('optionSample', tokens), { color: tokens.colors.accentText }]}
    >
      {value}
    </Text>
  );
}

/**
 * The large sample of an option screen drawn as a Word, its Lemma over its
 * Definition at the Word text sizes in effect, such as «Заграва» on
 * «Шрифт і розмір»: the caller sets the size it shows with a `FontSizeProvider`.
 */
export function OptionSampleWord({ lemma, definition }: { lemma: string; definition: string }) {
  const tokens = useTokens();
  const lemmaSize = useLemmaSize();
  const { definition: definitionSize } = useWordTextSizes();
  return (
    <View style={styles.word}>
      <WholeWordsText
        {...roleTextSize('heroWord')}
        testID="option-sample-lemma"
        text={lemma}
        size={lemmaSize}
        stepped
        typeRole="heroWord"
        style={[typeStyle('heroWord', tokens), { color: tokens.colors.ink }]}
      />
      <Text
        {...roleTextSize('definition')}
        testID="option-sample-definition"
        style={[typeStyle('definition', tokens), definitionSize, { color: tokens.colors.ink }]}
      >
        {definition}
      </Text>
    </View>
  );
}

/** An option's row: its label in the middle and its mark at the end, read by VoiceOver as a radio. */
function Option({
  label,
  line,
  on,
  testID,
  onPress,
}: {
  label: string;
  line: string | undefined;
  on: boolean;
  testID?: string | undefined;
  onPress: () => void;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityLabel={line === undefined ? label : `${label}. ${line}`}
      accessibilityState={{ selected: on }}
      {...voice}
      onPress={onPress}
      style={({ pressed }) => [styles.option, pressed && { backgroundColor: colors.surfaceSunken }]}
    >
      <View style={styles.label}>
        <Text
          {...roleTextSize('optionLabel')}
          style={[typeStyle('optionLabel', tokens), { color: colors.ink }]}
        >
          {label}
        </Text>
        {line !== undefined && (
          <Text
            {...roleTextSize('sub')}
            style={[typeStyle('sub', tokens), { color: colors.muted }]}
          >
            {line}
          </Text>
        )}
      </View>
      <ChoiceMark kind="checkbox" on={on} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  // Where every other Settings screen puts its header (app pass 29.11).
  bar: { paddingHorizontal: space[5], paddingTop: space[2], paddingBottom: space[4] },
  // The same side gutter as the bar and every other Settings screen (app pass 07.12).
  content: { paddingHorizontal: space[5], paddingBottom: space[8], gap: space[4] },
  card: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: drawing.sampleGap,
    padding: drawing.samplePadding,
  },
  explanation: { flex: 1, minWidth: drawing.explanationMinWidth },
  // A Word sample takes the card's whole width, so the explaining line drops under it.
  word: { width: '100%', gap: space[2] },
  option: {
    minHeight: minTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    paddingHorizontal: space[4],
    paddingVertical: drawing.optionPaddingVertical,
  },
  // At the row's start, as every other Settings row (app pass 07.12, B-20).
  label: { flex: 1 },
});
