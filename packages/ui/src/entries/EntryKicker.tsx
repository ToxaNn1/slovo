import { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { entryCardFrame, tightLineDrop, typeStyle, roleTextSize } from '../tokens';
import { DigitText } from '../primitives/DigitText';
import {
  fontPixelsPerPoint,
  shrunkFontSize,
  UnseenMeasure,
  useTextFit,
} from '../primitives/TextFit';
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
 * The least share of its size a card kicker shrinks to beside the corner
 * tiles; one that would need more drops whole under them, where the line is
 * the card's width.
 */
const KICKER_BESIDE_FLOOR = 0.8;

/**
 * A kicker in ink capitals over a card, as XSwipeV's «КАТЕГОРІЯ · … · 2 З 4»:
 * the card's place in a Category's or a Curated Collection's Feed. It keeps
 * one line (QA 10.12: wrapped, it took three lines on the iPhone SE, each
 * opening with «·»), shrinking as a whole to fit it. Beside the corner tiles,
 * a kicker that would shrink below `KICKER_BESIDE_FLOOR` tells its row, which
 * drops it under them. VoiceOver reads it as one.
 */
export function CardKicker({ text, testID }: { text: string; testID: string }) {
  const tokens = useTokens();
  const { voice } = useEdition();
  const reportTight = usePlateFit();
  // The no-break spaces keep a dot with the part after it, should iOS ever wrap the line.
  const line = kickerParts(text).join('');
  const { scale, onRoomLayout, onMeasureLayout } = useTextFit(text);
  const tight = reportTight !== undefined && scale !== undefined && scale < KICKER_BESIDE_FLOOR;
  useEffect(() => {
    if (tight) reportTight();
  }, [tight, reportTight]);
  const settled = scale !== undefined && !tight;
  const base = typeStyle('cardKicker', tokens);
  const look = [base, { color: tokens.colors.ink }];
  const sized = {
    fontSize: shrunkFontSize(
      base.fontSize,
      scale ?? 1,
      fontPixelsPerPoint(roleTextSize('cardKicker')),
    ),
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
        style={kickerLevel}
      >
        <DigitText
          {...roleTextSize('cardKicker')}
          testID={`${testID}-text`}
          numberOfLines={1}
          style={[look, sized, !settled && styles.hidden]}
        >
          {line}
        </DigitText>
      </View>
      {/* The whole kicker at its full size on one line, which tells how far to shrink. */}
      <UnseenMeasure>
        <DigitText
          {...roleTextSize('cardKicker')}
          testID={`${testID}-line`}
          onTextLayout={onMeasureLayout}
          style={look}
        >
          {line}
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
  hidden: { opacity: 0 },
});
