import { StyleSheet, Text, View } from 'react-native';

import { useWholeBlock } from '../primitives/WholeLines';
import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { typeRoles, typeStyle, roleTextSize } from '../tokens';

const role = typeRoles.exampleMark;

/**
 * The board sets the mark at 54/.6 in a box 26 tall and lets the glyph
 * overflow it. The word font (Unbounded Black) draws a line of 1.24 em, its
 * ascent .995 and descent .245, so drawn at its own line and lifted by the
 * board's half-leading the « lands where the board puts it, inside the tab.
 */
const BOARD_LINE = 0.6;
const ASCENT = 0.995;
const FONT_LINE = ASCENT + 0.245;
const lift = ((BOARD_LINE - FONT_LINE) * role.size) / 2;
/** How far the glyph, which stands on its baseline, hangs under its box. */
const HANG = Math.max(0, lift + ASCENT * role.size - role.lineHeight);
/**
 * The room between a mark and the Example, the same over it and under it
 * (owner 02.12): over it from the text's capitals, under it from its baseline.
 */
const OPEN_ROOM = 3;
const CLOSE_RISE = -13;

/**
 * A big red quote mark around a card's first Example in its tab «Приклад»
 * (boards p1 and XEntry2 e7): the opening one of the Edition's quote over the
 * Example, at the left, or the closing one under it, at the right (owner
 * 14.11), or nothing when that quote has no such mark. The Word card and the
 * Idiom card share it. A line set tighter than the font cut the glyph's top
 * on iOS and the tab clipped what rose over it, leaving two skewed bars.
 * A clamped tab keeps the mark whole as its box and the glyph's hang under
 * it: the glyph's own line, far taller than the box, reached over the
 * Example's last line and under the next one, so no cut fell under the quote
 * («Осавул» on the owner's phone stopped at its fifth line).
 */
export function ExampleMark({ testID, edge }: { testID: string; edge: 'open' | 'close' }) {
  const tokens = useTokens();
  const whole = useWholeBlock(HANG);
  const { strings } = useEdition();
  const [opening = '', closing = ''] = strings.wordCard.example.split('{text}');
  const mark = edge === 'open' ? opening : closing;
  if (mark === '') return null;
  return (
    <View
      {...whole}
      testID={`${testID}-box`}
      style={[styles.box, edge === 'open' ? styles.openBox : styles.closeBox]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Text
        {...roleTextSize('exampleMark')}
        testID={testID}
        style={[
          typeStyle('exampleMark', tokens),
          styles.mark,
          edge === 'open' ? styles.open : styles.close,
          { color: tokens.colors.accent },
        ]}
      >
        {mark}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { height: role.lineHeight },
  openBox: { marginBottom: OPEN_ROOM },
  // The glyph sits low in its line, so the closing box rises into the gap over it and
  // the mark stays close under the Example (owner 15.11).
  closeBox: { marginTop: CLOSE_RISE },
  mark: {
    position: 'absolute',
    top: lift,
    // The font's own line, which iOS draws whole; the box keeps the board's 26.
    lineHeight: FONT_LINE * role.size,
    paddingTop: 0,
    marginTop: 0,
    includeFontPadding: false,
  },
  open: { left: 0 },
  // The closing mark ends the quote at the right of the box, which spans the column.
  close: { right: 0 },
});
