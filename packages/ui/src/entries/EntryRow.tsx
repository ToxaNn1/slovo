import { ChoiceMark } from '../primitives/ChoiceMark';
import { withoutStress, type EntryRowModel } from '@slovo/core';
import type { ReactNode } from 'react';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { lowercased } from './capitalised';
import { entryRowSubtitle } from './entry-row-text';
import { useEdition } from '../providers/EditionProvider';
import { useListTextFactor } from '../providers/FontSizeProvider';
import {
  entryRow,
  rowPadding,
  space,
  STACK_AT_FONT_SCALE,
  typeStyle,
  roleSize,
  roleTextSize,
} from '../tokens';
import { useTextScale } from '../text-scale';
import { rowActionProps, SwipeableRow, type RowAction } from '../primitives/SwipeableRow';
import { useTokens } from '../providers/TokensProvider';

/** An action of an Entry row. */
export type EntryRowAction = RowAction;

/** The day on a row's chip: when it was added, Seen or is due, today's in the accent colour. */
export interface EntryRowDay {
  readonly label: string;
  readonly today: boolean;
}

/**
 * One Entry in a list (Favorites, Collections, History, Hidden and «Вчу»),
 * built from the Core's Entry row: its title over its second line, in the
 * Edition's words (a Correction's «замість …»). A screen can put its own line
 * under the title (`subtitle`). The rest is the `ListRow` it is drawn as.
 */
export function EntryRow({
  row,
  subtitle,
  testID = `entry-row-${row.entryId}`,
  ...rest
}: {
  row: EntryRowModel;
  /** The line under the title, in place of the row's second line. */
  subtitle?: string;
  testID?: string;
} & Omit<ListRowProps, 'title' | 'spokenTitle' | 'subtitle' | 'subtitleLines' | 'testID'>) {
  const { strings, voice } = useEdition();
  return (
    <ListRow
      {...rest}
      testID={testID}
      title={lowercased(row.title, voice.accessibilityLanguage)}
      spokenTitle={row.title}
      subtitle={subtitle ?? entryRowSubtitle(strings.correctionCard, row)}
    />
  );
}

interface ListRowProps {
  title: string;
  /** How VoiceOver reads the title, when it is not as drawn. */
  spokenTitle?: string;
  /** The line under the title. */
  subtitle: string;
  /** The most lines of the second line, its last cut short with «…»; VoiceOver reads it whole. */
  subtitleLines?: number;
  /** The day on a chip on the right, read last; the second line then wraps. */
  day?: EntryRowDay | undefined;
  trailing?: string;
  /** What VoiceOver reads for the row, in place of the title, subtitle and trailing text. */
  accessibilityLabel?: string;
  /** A button after the text, outside the row's own tap. */
  accessory?: ReactNode;
  onPress?: () => void;
  actions?: readonly EntryRowAction[] | undefined;
  /**
   * Whether the row is ticked, while its list picks several: a checkbox takes
   * the day's place, a tap ticks it and the swipe actions rest.
   */
  choice?: boolean | undefined;
  testID: string;
}

/**
 * A row of a word list: a title over a second line, on one line. The trailing
 * text is what the screen puts on the right (a kind, a time). A row of the
 * Saved lists carries its `day` on a chip on the right instead (board 09),
 * and its second line wraps. A tap opens what the row stands for; the actions
 * slide out from the right and are VoiceOver actions too.
 *
 * A screen can put a button after the text (`accessory`, the Hidden screen's
 * «Повернути»). A row with no `onPress` is read, not opened. Needs a
 * `GestureHandlerRootView` above it.
 */
export function ListRow({
  title,
  spokenTitle = title,
  subtitle,
  subtitleLines,
  day,
  trailing,
  accessibilityLabel: ownAccessibilityLabel,
  accessory,
  onPress,
  actions: ownActions = [],
  choice,
  testID,
}: ListRowProps) {
  const choosing = choice !== undefined;
  const actions = choosing ? [] : ownActions;
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const fontScale = useTextScale();
  // «Шрифт і розмір» grows the Lemma, its second line and its day, as it grows the Word card.
  const listFactor = useListTextFactor();
  const titleSize = scaled(roleSize('listWord'), listFactor);
  const subStyle = typeStyle('rowSub', tokens);
  const dayStyle = typeStyle('rowTrailing', tokens);
  // The voices break a word at the Stress mark, so VoiceOver reads the row without it.
  const accessibilityLabel = withoutStress(
    ownAccessibilityLabel ??
      [spokenTitle, subtitle, trailing, day?.label]
        .filter((part) => part !== undefined && part !== '')
        .join(', '),
  );
  const hasAccessory = accessory !== undefined;
  const stacked = hasAccessory && fontScale > STACK_AT_FONT_SCALE;
  const dayBelow = fontScale > STACK_AT_FONT_SCALE;

  const lines = (
    <>
      <View style={styles.titleLine}>
        {/* The Lemma stops growing at 1.3× and shrinks to its widest word, so it never breaks one. */}
        <View style={styles.title}>
          <WholeWordsText
            {...roleTextSize('listWord')}
            size={titleSize}
            text={title}
            typeRole="listWord"
            style={[typeStyle('listWord', tokens), { color: colors.ink }]}
          />
        </View>
        {trailing !== undefined && (
          <Text
            {...roleTextSize('rowTrailing')}
            style={[typeStyle('rowTrailing', tokens), styles.trailing, { color: colors.muted }]}
          >
            {trailing}
          </Text>
        )}
      </View>
      <Text
        {...roleTextSize('rowSub')}
        style={[
          subStyle,
          scaled({ fontSize: subStyle.fontSize, lineHeight: subStyle.lineHeight }, listFactor),
          { color: colors.muted },
        ]}
        numberOfLines={subtitleLines ?? (hasAccessory || day !== undefined ? undefined : 1)}
      >
        {subtitle}
      </Text>
    </>
  );
  const text = choosing ? (
    <View style={styles.withDay}>
      <View style={styles.lines}>{lines}</View>
      <ChoiceMark kind="checkbox" on={choice} testID={`${testID}-choice`} />
    </View>
  ) : day === undefined ? (
    lines
  ) : (
    <View style={dayBelow ? styles.dayBelow : styles.withDay}>
      <View style={dayBelow ? styles.linesAbove : styles.lines}>{lines}</View>
      <View
        testID={`${testID}-day`}
        style={[styles.day, { backgroundColor: day.today ? colors.accent : colors.surfaceSunken }]}
      >
        <Text
          {...roleTextSize('rowTrailing')}
          style={[
            dayStyle,
            scaled({ fontSize: dayStyle.fontSize, lineHeight: dayStyle.lineHeight }, listFactor),
            { color: day.today ? colors.onAccent : colors.ink },
          ]}
        >
          {day.label}
        </Text>
      </View>
    </View>
  );
  const textStyle = [
    styles.row,
    hasAccessory && styles.rowBesideAccessory,
    stacked && styles.rowAboveAccessory,
  ];

  return (
    <SwipeableRow
      testID={testID}
      actions={actions}
      containerStyle={[styles.container, { borderColor: colors.line }]}
    >
      <View
        style={[
          { backgroundColor: colors.background },
          hasAccessory && styles.withAccessory,
          stacked && styles.withAccessoryStacked,
        ]}
      >
        {onPress === undefined ? (
          <View
            testID={`${testID}-text`}
            accessible
            accessibilityLabel={accessibilityLabel}
            {...voice}
            style={textStyle}
          >
            {text}
          </View>
        ) : (
          <Pressable
            testID={`${testID}-open`}
            accessibilityRole={choosing ? 'checkbox' : 'button'}
            {...(choosing && { accessibilityState: { checked: choice } })}
            accessibilityLabel={accessibilityLabel}
            {...rowActionProps(actions)}
            {...voice}
            onPress={onPress}
            style={({ pressed }) => [
              textStyle,
              { backgroundColor: colors.background },
              pressed && styles.pressed,
            ]}
          >
            {text}
          </Pressable>
        )}
        {accessory}
      </View>
    </SwipeableRow>
  );
}

/** A size grown by the in-app text size's factor. */
function scaled(
  size: { fontSize: number; lineHeight: number },
  factor: number,
): { fontSize: number; lineHeight: number } {
  return { fontSize: size.fontSize * factor, lineHeight: size.lineHeight * factor };
}

const styles = StyleSheet.create({
  // The design's word rows sit in from the screen's edge, a hairline under each.
  container: { borderBottomWidth: 1, marginHorizontal: space[5] },
  pressed: { opacity: entryRow.pressedOpacity },
  row: {
    minHeight: entryRow.minHeight,
    paddingVertical: rowPadding,
    paddingHorizontal: entryRow.inset,
    gap: entryRow.lineGap,
  },
  // The button takes the right edge, so the text stops short of it and the row's padding moves out.
  withAccessory: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: entryRow.inset,
    gap: space[3],
  },
  rowBesideAccessory: { flex: 1, paddingRight: 0 },
  // At the largest text sizes the button drops under the text instead of squeezing it.
  withAccessoryStacked: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    paddingLeft: entryRow.inset,
    paddingBottom: rowPadding,
  },
  rowAboveAccessory: { flex: 0, alignSelf: 'stretch', paddingLeft: 0, paddingBottom: space[2] },
  // At the largest text sizes the trailing text drops under the title instead of squeezing it.
  titleLine: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    columnGap: entryRow.titleGap,
  },
  title: { flex: 1 },
  // The day's chip keeps its width; the lines take the rest and wrap.
  withDay: { flexDirection: 'row', alignItems: 'center', gap: entryRow.dayGap },
  // At a large text size the day's chip goes under the lines, which take the row's whole width.
  dayBelow: { alignItems: 'flex-start', gap: entryRow.dayGap },
  lines: { flex: 1, gap: entryRow.lineGap },
  linesAbove: { alignSelf: 'stretch', gap: entryRow.lineGap },
  day: {
    flexShrink: 0,
    minHeight: entryRow.day.height,
    paddingHorizontal: entryRow.day.paddingHorizontal,
    borderRadius: entryRow.day.radius,
    justifyContent: 'center',
  },
  trailing: { flexShrink: 0 },
});
