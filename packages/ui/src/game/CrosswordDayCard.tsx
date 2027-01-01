import { sentences } from '@slovo/core';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import {
  crosswordDayCard,
  crosswordHubCard,
  gameHub,
  pressedFade,
  STACK_AT_FONT_SCALE,
  typeStyle,
  roleTextSize,
  hardShadow,
} from '../tokens';
import { useTextScale } from '../text-scale';
import { DigitText } from '../primitives/DigitText';
import { WholeWordsText } from '../primitives/WholeWordsText';

/** A place of a Daily Crossword's small grid: dark where no word reads through, else a cell with the letter in it, if any. */
export type CrosswordMiniCell =
  { readonly kind: 'block' } | { readonly kind: 'cell'; readonly letter: string | undefined };

/** A place of the small grid on the unsolved card: a block, a cell, or a red one (the first Word, or a letter in). */
export type CrosswordHubCell = 'block' | 'cell' | 'lit';

/** The unsolved card's small grid by row and column. */
export type CrosswordHubGrid = readonly (readonly CrosswordHubCell[])[];

/**
 * How far today's crossing Daily Crossword has come, as its card draws it:
 * not started, with its size and count of Words and «Почати»; started, with
 * the Words solved of all, drawn as a bar and read as `progress`, and
 * «Продовжити»; or solved, with its small grid,
 * the solved mark and the time line, if the record has a time.
 */
export type CrosswordDayCardState =
  | {
      readonly kind: 'start';
      readonly line: string;
      readonly action: string;
      readonly grid: CrosswordHubGrid;
    }
  | {
      readonly kind: 'resume';
      readonly line: string;
      readonly action: string;
      readonly solved: number;
      readonly total: number;
      /** What VoiceOver reads for the bar of the Words solved, e.g. «Розгадано 3 з 9 слів». */
      readonly progress: string;
      readonly grid: CrosswordHubGrid;
    }
  | {
      readonly kind: 'solved';
      readonly mark: string;
      readonly result: string | undefined;
      /** The small grid by row and column: `true` for a cell a Word reads through, `false` for a block. */
      readonly grid: readonly (readonly boolean[])[];
    };

/**
 * The crossing Daily Crossword's card on the hub. Not solved yet, as board
 * «Таймлайн + клини» draws it: a red stripe at the left, the red «Щодня
 * нове» tag, its slanted name, the day with the size and count of Words (or,
 * once started, the day over a slanted bar of the Words solved), its red
 * button («Розгадати», «Продовжити»), and its small grid tilted at the right,
 * the first Word or the letters in so far red. Once solved, board 08's ink
 * card with its grid of red cells, «✓ Розвʼязано» and the time line. A tap
 * anywhere on it opens the crossword's screen, and VoiceOver reads it as one
 * button. The texts and button's row carries the test ID `${testID}-row`; at
 * the largest text sizes the grid (`${testID}-grid`) steps aside, so the
 * name keeps the card's width. The solved grid's cells carry the test ID
 * `${testID}-cell-${row}-${column}`, or `-block-` where no Word reads through.
 */
export function CrosswordDayCard({
  title,
  kicker,
  state,
  onPress,
  testID,
}: {
  /** Its name, such as «Кросворд дня»; on the solved card with the day, «Кросворд дня · 2 листопада». */
  title: string;
  /** The filled tag over the name while unsolved, such as «Щодня нове». */
  kicker: string;
  state: CrosswordDayCardState;
  /** Opens the crossword's screen. */
  onPress: () => void;
  testID?: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const label =
    state.kind === 'solved'
      ? sentences([title, state.mark, state.result])
      : sentences([
          kicker,
          title,
          state.line,
          state.kind === 'resume' ? state.progress : undefined,
          state.action,
        ]);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      {...voice}
      onPress={onPress}
      style={({ pressed }) => [
        state.kind === 'solved'
          ? [
              styles.card,
              {
                borderRadius: tokens.radii.card,
                backgroundColor: colors.ink,
                borderColor: colors.ink,
              },
            ]
          : [
              styles.hubCard,
              {
                backgroundColor:
                  tokens.colorScheme === 'dark' ? colors.surfaceSunken : colors.surface,
                borderColor: tokens.colorScheme === 'dark' ? colors.tile : colors.tileEdge,
                ...hardShadow({ depth: hub.depth, color: colors.tileEdge }),
              },
            ],
        { opacity: pressed ? pressedFade : 1 },
      ]}
    >
      {state.kind === 'solved' ? (
        <SolvedBody title={title} state={state} testID={testID} />
      ) : (
        <HubBody title={title} kicker={kicker} state={state} testID={testID} />
      )}
    </Pressable>
  );
}

/** The unsolved card's stripe, texts, button and tilted grid. */
function HubBody({
  title,
  kicker,
  state,
  testID,
}: {
  title: string;
  kicker: string;
  state: Extract<CrosswordDayCardState, { kind: 'start' | 'resume' }>;
  testID: string | undefined;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const stacked = useTextScale() > STACK_AT_FONT_SCALE;
  return (
    <>
      <View style={[styles.stripe, { backgroundColor: colors.accent }]} />
      <View testID={testID === undefined ? undefined : `${testID}-row`} style={styles.hubRow}>
        <View style={styles.hubTexts}>
          <View style={styles.hubLines}>
            <View style={[styles.kicker, { backgroundColor: colors.accent }]}>
              <Text
                {...roleTextSize('hubTag')}
                style={[typeStyle('hubTag', tokens), { color: colors.onAccent }]}
              >
                {kicker}
              </Text>
            </View>
            {/* Whole words: beside the grid on a 360 pt phone «Кросворд» broke inside itself. */}
            <View style={styles.slanted}>
              <WholeWordsText
                {...roleTextSize('crosswordHubTitle')}
                text={title}
                typeRole="crosswordHubTitle"
                style={[typeStyle('crosswordHubTitle', tokens), { color: colors.ink }]}
              />
            </View>
            <Text
              {...roleTextSize('crosswordDayLine')}
              style={[typeStyle('crosswordDayLine', tokens), { color: colors.muted }]}
            >
              {state.line}
            </Text>
            {state.kind === 'resume' && (
              <View style={[styles.bar, { backgroundColor: colors.silhouette }]}>
                <View
                  style={[
                    styles.barFill,
                    {
                      backgroundColor: colors.ink,
                      width: `${String((100 * state.solved) / Math.max(state.total, 1))}%`,
                    },
                  ]}
                />
              </View>
            )}
          </View>
          <View
            style={[
              styles.hubButton,
              {
                backgroundColor: colors.accent,
                ...hardShadow({ depth: hub.button.depth, color: colors.accentEdge }),
                borderRadius: tokens.radii.button,
              },
            ]}
          >
            <DigitText
              {...roleTextSize('hubButton')}
              // One line, shrunk beside the grid: «Розгада / ти» broke at a large text size.
              numberOfLines={1}
              adjustsFontSizeToFit
              style={[typeStyle('hubButton', tokens), { color: colors.onAccent }]}
            >
              {state.action}
            </DigitText>
          </View>
        </View>
        {!stacked && (
          <View testID={testID === undefined ? undefined : `${testID}-grid`} style={styles.hubGrid}>
            {state.grid.map((cells, row) => (
              <View key={row} style={styles.hubGridRow}>
                {cells.map((cell, column) => (
                  <View
                    key={column}
                    style={[
                      styles.hubCell,
                      {
                        backgroundColor:
                          cell === 'lit'
                            ? colors.accent
                            : cell === 'cell'
                              ? colors.ink
                              : 'transparent',
                      },
                    ]}
                  />
                ))}
              </View>
            ))}
          </View>
        )}
      </View>
    </>
  );
}

/** The solved card's name, grid of red cells, mark and time line (board 08). */
function SolvedBody({
  title,
  state,
  testID,
}: {
  title: string;
  state: Extract<CrosswordDayCardState, { kind: 'solved' }>;
  testID: string | undefined;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  return (
    <View style={styles.solved}>
      <Text
        {...roleTextSize('crosswordCardTitle')}
        style={[typeStyle('crosswordCardTitle', tokens), { color: colors.background }]}
      >
        {title}
      </Text>
      <View style={styles.solvedBody}>
        <View style={styles.grid}>
          {state.grid.map((cells, row) => (
            <View key={row} style={styles.gridRow}>
              {cells.map((cell, column) => (
                <View
                  key={column}
                  testID={
                    testID === undefined
                      ? undefined
                      : `${testID}-${cell ? 'cell' : 'block'}-${String(row)}-${String(column)}`
                  }
                  style={[
                    styles.cell,
                    cell
                      ? { backgroundColor: colors.accent }
                      : {
                          backgroundColor: colors.background,
                          opacity: crosswordDayCard.blockOpacity,
                        },
                  ]}
                />
              ))}
            </View>
          ))}
        </View>
        <View style={styles.lines}>
          {/* Whole words even at the largest text: «Розгадан / о» broke (app pass 07.12, A-18). */}
          <WholeWordsText
            {...roleTextSize('crosswordCardMark')}
            text={state.mark}
            typeRole="crosswordCardMark"
            style={[typeStyle('crosswordCardMark', tokens), { color: colors.accentText }]}
          />
          {state.result === undefined ? null : (
            <Text
              {...roleTextSize('crosswordCardLine')}
              style={[
                typeStyle('crosswordCardLine', tokens),
                styles.result,
                { color: colors.background },
              ]}
            >
              {state.result}
            </Text>
          )}
        </View>
      </View>
    </View>
  );
}

const { mini, bar } = crosswordDayCard;
const hub = crosswordHubCard;

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, padding: crosswordDayCard.padding },
  hubCard: {
    padding: hub.padding,
    borderRadius: hub.radius,
    borderWidth: StyleSheet.hairlineWidth,
  },
  stripe: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: hub.stripe,
    borderTopLeftRadius: hub.radius,
    borderBottomLeftRadius: hub.radius,
  },
  hubRow: { flexDirection: 'row', alignItems: 'stretch', gap: hub.gap },
  hubTexts: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'space-between',
    gap: hub.gap,
    paddingLeft: hub.textsIndent,
  },
  hubLines: { gap: hub.lineGap },
  kicker: {
    alignSelf: 'flex-start',
    paddingHorizontal: gameHub.tag.paddingHorizontal,
    paddingVertical: gameHub.tag.paddingVertical,
    transform: [{ skewX: gameHub.tag.skew }],
  },
  slanted: { transform: [{ skewX: gameHub.titleSkew }] },
  hubButton: {
    alignSelf: 'flex-start',
    minHeight: hub.button.height,
    paddingHorizontal: hub.button.paddingHorizontal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hubGrid: { alignSelf: 'center', gap: hub.mini.gap, transform: [{ rotate: hub.mini.tilt }] },
  hubGridRow: { flexDirection: 'row', gap: hub.mini.gap },
  hubCell: { width: hub.mini.cell, height: hub.mini.cell, borderRadius: hub.mini.radius },
  lines: { flex: 1, minWidth: 0, gap: crosswordDayCard.lineGap },
  bar: { height: bar.height, transform: [{ skewX: bar.skew }] },
  barFill: { height: '100%' },
  solved: { gap: crosswordDayCard.gap },
  solvedBody: { flexDirection: 'row', alignItems: 'center', gap: crosswordDayCard.solvedGap },
  grid: { gap: mini.gap },
  gridRow: { flexDirection: 'row', gap: mini.gap },
  cell: { width: mini.cell, height: mini.cell, borderRadius: mini.radius },
  result: { opacity: crosswordDayCard.resultOpacity },
});
