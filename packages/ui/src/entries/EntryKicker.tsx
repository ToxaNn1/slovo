import { Platform, StyleSheet, View } from 'react-native';

import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { entryCardFrame, tightLineDrop, typeStyle, roleTextSize } from '../tokens';
import { DigitText } from '../primitives/DigitText';
import { UnseenMeasure, useTextFit } from '../primitives/TextFit';
import { usePlateFit } from './KickerRow';

/**
 * The kind of a tabbed Entry card (board XEntry2, owner's card design 02.12),
 * such as «СИНОНІМИ», «ВИПРАВЛЕННЯ», «ПРИСЛІВ'Я» or «СЛОВО ДНЯ · 7.11»: dark
 * capitals on a red plate, slanted together with the plate. VoiceOver reads
 * the label as written. Beside the corner tiles it lets its label wrap and
 * tells its row when it does, so the row drops it whole under them; alone it
 * keeps one line and shrinks a little rather than overrun it.
 */
export function EntryKicker({ label, testID }: { label: string; testID: string }) {
  const tokens = useTokens();
  const { voice } = useEdition();
  const reportTight = usePlateFit();
  const fit =
    reportTight === undefined
      ? { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.8 }
      : {
          onTextLayout: (event: { nativeEvent: { lines: readonly unknown[] } }) => {
            if (event.nativeEvent.lines.length > 1) reportTight();
          },
        };
  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel={label}
      {...voice}
      style={[styles.plate, { backgroundColor: tokens.colors.accent }]}
    >
      <DigitText
        {...roleTextSize('cardKicker')}
        {...fit}
        style={[typeStyle('cardKicker', tokens), { color: tokens.colors.onAccent }]}
      >
        {label}
      </DigitText>
    </View>
  );
}

/**
 * A kicker in ink capitals over a card, as XSwipeV's «КАТЕГОРІЯ · … · 2 З 4»:
 * the card's place in a Category's or a Curated Collection's Feed. It wraps
 * only before a «·», so a dot never ends a line and a part such as the
 * Category's name «Природа і погода» stays on one line; a part wider than the
 * line shrinks to fit it. VoiceOver reads it as one.
 */
export function CardKicker({ text, testID }: { text: string; testID: string }) {
  const tokens = useTokens();
  const { voice } = useEdition();
  const parts = kickerParts(text);
  // Every part shrinks by the share its widest one needs to fit the line.
  const { scale, onRoomLayout, onMeasureLayout } = useTextFit(text);
  const settled = scale !== undefined;
  const base = typeStyle('cardKicker', tokens);
  const look = [base, { color: tokens.colors.ink }];
  const sized = {
    fontSize: base.fontSize * (scale ?? 1),
    lineHeight: base.lineHeight * (scale ?? 1),
    letterSpacing: base.letterSpacing * (scale ?? 1),
  };
  return (
    <View>
      <View
        testID={testID}
        accessible
        accessibilityLabel={text}
        {...voice}
        onLayout={onRoomLayout}
        style={[styles.parts, kickerLevel]}
      >
        {parts.map((part, index) => (
          <DigitText
            {...roleTextSize('cardKicker')}
            key={index}
            style={[look, sized, styles.part, !settled && styles.hidden]}
          >
            {part}
          </DigitText>
        ))}
      </View>
      {/* Each part at its full width on a line of its own, which tells how far to shrink. */}
      <UnseenMeasure>
        <DigitText
          {...roleTextSize('cardKicker')}
          testID={`${testID}-parts`}
          onTextLayout={onMeasureLayout}
          style={look}
        >
          {parts.join('\n')}
        </DigitText>
      </UnseenMeasure>
    </View>
  );
}

/** A no-break space, which holds the words on its sides on one line. */
const NO_BREAK = '\u00A0';

/**
 * The kicker's parts, each kept on one line: every part after the first opens
 * with its «·», so a line breaks only before a dot and never leaves one at its
 * end; every part but the last ends with the space before the next dot.
 */
export function kickerParts(text: string): readonly string[] {
  // The Edition may already hold the space before a dot with a no-break space.
  const parts = text.split(/[ \u00A0]·[ \u00A0]/);
  return parts.map((part, index) => {
    const opened = index === 0 ? part : `·${NO_BREAK}${part}`;
    return index < parts.length - 1 ? `${opened}${NO_BREAK}` : opened;
  });
}

/**
 * Moves a kicker's tight line down on iOS to where the board's CSS draws it,
 * so its capitals sit level with the middle of the corner tiles beside it.
 */
const kickerLevel =
  Platform.OS === 'ios' ? { transform: [{ translateY: tightLineDrop('cardKicker') }] } : {};

const styles = StyleSheet.create({
  plate: {
    alignSelf: 'flex-start',
    flexShrink: 1,
    marginLeft: entryCardFrame.kindPlate.inset,
    paddingVertical: entryCardFrame.kindPlate.paddingVertical,
    paddingHorizontal: entryCardFrame.kindPlate.paddingHorizontal,
    transform: [{ skewX: entryCardFrame.kindPlate.skew }],
  },
  parts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline' },
  // A part keeps its width and wraps to the next line whole; only one wider than the line shrinks.
  part: { flexShrink: 0, maxWidth: '100%' },
  hidden: { opacity: 0 },
});
