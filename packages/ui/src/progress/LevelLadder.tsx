import { useRef } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type ScrollViewInstance,
} from 'react-native';

import { WholeWordsText } from '../primitives/WholeWordsText';
import { Wedge } from '../primitives/Wedge';
import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { levelLadder, tightLineDrop, typeStyle, roleTextSize } from '../tokens';

/** Where the reader stands on a rung of the ladder. */
export type LadderState = 'passed' | 'current' | 'ahead';

/** One card of the row: a Level name, its range of Levels, its first Level and its state. */
export interface LevelLadderRung {
  /** The Level name. */
  readonly name: string;
  /** The range of Levels the name covers, such as «Рівні 5–9». */
  readonly caption: string;
  /** The first Level of the range, drawn in the card's wedge. */
  readonly first: number;
  readonly state: LadderState;
}

/**
 * The Profile's Levels row (owner decisions 12, 16): a card per Level name in
 * one row, each with the first Level of its range in the Level wedge, its
 * name, its range and its state tag, the current one filled. The Level and
 * the way to the next name are the Level card's, above it, so nothing repeats
 * them under the row. Each card carries the test ID `${testID}-${index}` and
 * its first Level `${testID}-${index}-first`.
 */
export function LevelLadder({
  rungs,
  tags,
  testID,
}: {
  rungs: readonly LevelLadderRung[];
  /** The state tags, such as «ПРОЙДЕНО», «ЗАРАЗ» and «ПОПЕРЕДУ». */
  tags: Readonly<Record<LadderState, string>>;
  testID?: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const id = (suffix: string) => (testID === undefined ? undefined : `${testID}-${suffix}`);
  const { wedge } = levelLadder;
  const names = rungs.map(({ name }) => name);
  const row = useRef<ScrollViewInstance>(null);
  // The row opens on the current card, not the first, once it is laid out (app pass 06.12).
  const shown = useRef(false);
  const showCurrent = (event: LayoutChangeEvent) => {
    if (shown.current) return;
    shown.current = true;
    row.current?.scrollTo({
      x: Math.max(event.nativeEvent.layout.x - levelLadder.gap, 0),
      animated: false,
    });
  };

  return (
    <ScrollView
      ref={row}
      showsVerticalScrollIndicator={false}
      showsHorizontalScrollIndicator={false}
      testID={testID}
      horizontal
      contentContainerStyle={styles.row}
    >
      {rungs.map((rung, index) => {
        const current = rung.state === 'current';
        const text = current ? colors.onAccent : colors.ink;
        const face = {
          passed: { ring: colors.accent, fill: colors.ink, number: colors.accent },
          current: { ring: colors.onAccent, fill: colors.background, number: colors.ink },
          ahead: { ring: colors.silhouette, fill: colors.silhouette, number: colors.muted },
        }[rung.state];
        return (
          <View
            key={rung.caption}
            testID={id(String(index))}
            accessible
            accessibilityLabel={`${rung.caption}, ${rung.name}, ${tags[rung.state]}`}
            {...voice}
            onLayout={current ? showCurrent : undefined}
            style={[
              styles.card,
              {
                backgroundColor: current ? colors.accent : colors.tile,
                borderColor: current ? colors.accent : colors.tileEdge,
              },
            ]}
          >
            <View style={styles.wedge}>
              <Wedge
                points={wedge.shape}
                color={face.ring}
                width={wedge.width}
                height={wedge.height}
                style={StyleSheet.absoluteFill}
              />
              <Wedge
                points={wedge.shape}
                color={face.fill}
                width={wedge.width * (1 - 2 * wedge.inset)}
                height={wedge.height * (1 - 2 * wedge.inset)}
                style={styles.inset}
              />
              <Text
                {...roleTextSize('ladderNumber')}
                testID={id(`${String(index)}-first`)}
                style={[typeStyle('ladderNumber', tokens), { color: face.number }, numberDrop]}
              >
                {String(rung.first)}
              </Text>
            </View>
            {/* Every name at the size the longest of them fits at: a name that shrank alone read
                as a lesser rank (27.12). */}
            <WholeWordsText
              {...roleTextSize('ladderName')}
              {...voice}
              testID={id(`${String(index)}-name`)}
              text={rung.name}
              sharedWords={names}
              typeRole="ladderName"
              style={[typeStyle('ladderName', tokens), { color: text }]}
            />
            {/* The card keeps its width: at a large text size these stop growing, and a word
                still too wide for the card shrinks rather than break. */}
            <WholeWordsText
              {...roleTextSize('ladderCaption')}
              {...voice}
              text={rung.caption}
              typeRole="ladderCaption"
              style={[typeStyle('ladderCaption', tokens), { color: text }]}
            />
            <WholeWordsText
              {...roleTextSize('soonTag')}
              {...voice}
              text={tags[rung.state]}
              typeRole="soonTag"
              style={[typeStyle('soonTag', tokens), { color: text }]}
            />
          </View>
        );
      })}
    </ScrollView>
  );
}

/** iOS lays the tight number line from its foot, so a first Level stood against its wedge's top. */
const numberDrop =
  Platform.OS === 'ios' ? { transform: [{ translateY: tightLineDrop('ladderNumber') }] } : {};

const styles = StyleSheet.create({
  row: { gap: levelLadder.gap },
  card: {
    width: levelLadder.card.width,
    padding: levelLadder.card.padding,
    borderRadius: levelLadder.card.radius,
    borderWidth: levelLadder.card.border,
    gap: levelLadder.card.gap,
  },
  wedge: {
    width: levelLadder.wedge.width,
    height: levelLadder.wedge.height,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inset: {
    position: 'absolute',
    top: levelLadder.wedge.height * levelLadder.wedge.inset,
    left: levelLadder.wedge.width * levelLadder.wedge.inset,
  },
});
