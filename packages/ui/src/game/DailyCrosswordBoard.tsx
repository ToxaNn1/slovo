import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { roleTextSize, space, typeStyle } from '../tokens';
import {
  CrossingClueBar,
  CrossingGrid,
  type CrossingGridCell,
  type CrosswordPlace,
} from './CrossingGrid';
import { LetterWheel, type WheelMiss } from './LetterWheel';

/** The crossing Daily Crossword as its board draws it, and the reader's moves on it. */
export interface DailyCrosswordBoardPlay {
  readonly cells: readonly (readonly CrossingGridCell[])[];
  /** The current Word's chip, e.g. «1→», its clue and what VoiceOver reads for the clue. */
  readonly clue: { readonly number: string; readonly text: string; readonly label: string };
  /** Every Word's chip and clue, whose tallest bar the clue bar keeps the room of. */
  readonly clues: readonly { readonly number: string; readonly clue: string }[];
  /** The Letter Wheel's letters, tile by tile. */
  readonly wheel: readonly string[];
  /** The tiles of the trace, first to last. */
  readonly trace: readonly number[];
  /** The last trace that spelled no Word, which the wheel shows in ink and shakes. */
  readonly miss: WheelMiss | undefined;
  /** Whether a Word is solved yet, which shortens the line over the wheel. */
  readonly entered: boolean;
  /** Whether the hand coach shows, until the reader's first touch. */
  readonly coach: boolean;
  readonly select: (place: CrosswordPlace) => void;
  readonly next: () => void;
  readonly extend: (tile: number) => void;
  readonly stepBack: () => void;
  readonly release: () => void;
}

/**
 * The crossing Daily Crossword's play area, as board 08 orders it: the grid,
 * the current Word's clue bar with «next» under it, one line of help and the
 * Letter Wheel at the foot; the solved line in place of the clue bar and the
 * wheel once every Word is solved. It holds no rules: it draws `play` and
 * hands its moves back.
 *
 * It shares out the room it is given. While the finger traces the wheel the
 * board holds still to the screen: on a short screen the grid shrinks to its
 * least cell first, then the clue bar gives up the height it keeps for the
 * longest clue, then the Letter Wheel draws smaller. With VoiceOver on, or once
 * solved, it scrolls instead and every part keeps its size.
 */
export function DailyCrosswordBoard({
  play,
  solved,
  accessibleMode,
  texts,
  testID,
}: {
  play: DailyCrosswordBoardPlay;
  solved: boolean;
  /** Tiles as buttons and «Перевірити», as with VoiceOver on. */
  accessibleMode: boolean;
  texts: {
    /** What VoiceOver reads for «next», such as «Наступне слово». */
    next: string;
    /** The line on how to trace, until a Word is solved. */
    wheelHint: string;
    /** The short line on how to trace, once a Word is solved. */
    wheelHintShort: string;
    /** The line for a trace that spelled no Word. */
    miss: string;
    /** «Розвʼязано!». */
    solved: string;
    /** «Перевірити». */
    check: string;
    /** What VoiceOver reads for a tile of the wheel. */
    tileLabel: (letter: string) => string;
  };
  testID: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const scrolls = accessibleMode || solved;
  const { miss } = play;
  return (
    <ScrollView
      testID={testID}
      showsVerticalScrollIndicator={false}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[styles.column, scrolls ? styles.fill : styles.fit]}
      scrollEnabled={scrolls}
    >
      <CrossingGrid
        testID={`${testID}-grid`}
        cells={play.cells}
        onSelect={play.select}
        style={styles.gridYield}
      />
      <View testID={`${testID}-play`} style={styles.play}>
        {!solved && (
          <CrossingClueBar
            testID={`${testID}-clue`}
            number={play.clue.number}
            clue={play.clue.text}
            clues={play.clues}
            label={play.clue.label}
            next={texts.next}
            onNext={play.next}
            style={styles.clueYield}
          />
        )}
        {solved ? (
          <Text
            testID={`${testID}-solved`}
            {...voice}
            {...roleTextSize('crosswordSolved')}
            style={[
              typeStyle('crosswordSolved', tokens),
              styles.solved,
              { color: colors.accentText },
            ]}
          >
            {texts.solved}
          </Text>
        ) : (
          <LetterWheel
            testID={`${testID}-wheel`}
            letters={play.wheel}
            trace={play.trace}
            miss={miss}
            coach={play.coach}
            accessibleMode={accessibleMode}
            onExtend={play.extend}
            onStepBack={play.stepBack}
            onRelease={play.release}
            // The miss line takes the place of the line on how to trace, so the slot over the
            // wheel holds one line of help at a time and keeps its size.
            help={
              miss === undefined
                ? { text: play.entered ? texts.wheelHintShort : texts.wheelHint, tone: 'muted' }
                : { text: texts.miss, tone: 'ink', testID: `${testID}-miss` }
            }
            texts={{ tileLabel: texts.tileLabel, check: texts.check }}
            style={styles.wheelYield}
          />
        )}
      </View>
    </ScrollView>
  );
}

/**
 * How readily the clue bar and the Letter Wheel give up height beside a part that yields at 1:
 * so little that the other part gives up all it can first.
 */
const BARELY = 0.001;

const styles = StyleSheet.create({
  // Board 08's spacing.
  column: { paddingHorizontal: space[4], paddingBottom: space[2] },
  // Scrolling: as tall as the parts at their full size, or the screen when they are shorter.
  fill: { flexGrow: 1 },
  // Held still: as tall as the screen and no taller, so the parts share out its height.
  fit: { flex: 1 },
  // The grid yields first, down to its least cell, which its room keeps as its least height.
  gridYield: { flexShrink: 1 },
  // The clue bar and the wheel under it grow into spare room and give up height once the grid
  // is at its least.
  play: { flexGrow: 1, flexShrink: BARELY, alignSelf: 'stretch' },
  // Inside, the clue bar gives up the height it keeps for a longer clue before the wheel any.
  clueYield: { flexShrink: 1 },
  wheelYield: { flexGrow: 1, flexShrink: BARELY },
  solved: { textAlign: 'center', marginTop: space[4] },
});
