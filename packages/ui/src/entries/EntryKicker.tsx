import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import {
  entryCardFrame,
  fontScaleCap,
  kickerMeasureWidth,
  tightLineDrop,
  typeStyle,
} from '../tokens';
import { DigitText } from '../primitives/DigitText';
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
        maxFontSizeMultiplier={fontScaleCap.number}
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
 * only after a «·», so a part such as the Category's name «Природа і погода»
 * stays on one line, and a part wider than the line shrinks to fit it.
 * VoiceOver reads it as one.
 */
export function CardKicker({ text, testID }: { text: string; testID: string }) {
  const tokens = useTokens();
  const { voice } = useEdition();
  const parts = kickerParts(text);
  const [room, setRoom] = useState<number>();
  const [widths, setWidths] = useState<{
    readonly text: string;
    readonly each: readonly number[];
  }>();
  const measured = widths?.text === text ? widths.each : [];
  const widest = Math.max(0, ...measured.filter(Number.isFinite));
  // Every part shrinks by the share its widest one needs to fit the line, with a point of slack.
  const scale = room !== undefined && widest > room ? (room - 1) / widest : 1;
  const settled = room !== undefined && parts.every((_, index) => measured[index] !== undefined);
  const base = typeStyle('cardKicker', tokens);
  const look = [base, { color: tokens.colors.ink }];
  const sized = {
    fontSize: base.fontSize * scale,
    lineHeight: base.lineHeight * scale,
    letterSpacing: base.letterSpacing * scale,
  };
  return (
    <View>
      <View
        testID={testID}
        accessible
        accessibilityLabel={text}
        {...voice}
        onLayout={(event) => {
          setRoom(event.nativeEvent.layout.width);
        }}
        style={[styles.parts, kickerLevel]}
      >
        {parts.map((part, index) => (
          <DigitText
            key={index}
            // At the largest text size a narrow column broke its words and filled the screen (#2257).
            maxFontSizeMultiplier={fontScaleCap.number}
            style={[look, sized, styles.part, !settled && styles.hidden]}
          >
            {part}
          </DigitText>
        ))}
      </View>
      {/* Each part at its full width, unseen and off the line, which tells how far to shrink. */}
      <View style={styles.measure} pointerEvents="none" accessibilityElementsHidden>
        {parts.map((part, index) => (
          <DigitText
            key={index}
            maxFontSizeMultiplier={fontScaleCap.number}
            style={[look, styles.natural]}
            onLayout={(event) => {
              const { width } = event.nativeEvent.layout;
              setWidths((before) => {
                const each = before?.text === text ? [...before.each] : [];
                each[index] = width;
                return { text, each };
              });
            }}
          >
            {part}
          </DigitText>
        ))}
      </View>
    </View>
  );
}

/** A no-break space, which holds the words on its sides on one line. */
const NO_BREAK = '\u00A0';

/**
 * The kicker's parts, each kept on one line: the text up to and with each
 * «·», and a space after it where the line may break.
 */
export function kickerParts(text: string): readonly string[] {
  // The Edition may already hold the space before a dot with a no-break space.
  const parts = text.split(/[ \u00A0]·[ \u00A0]/);
  return parts.map((part, index) =>
    index < parts.length - 1 ? `${part}${NO_BREAK}·${NO_BREAK}` : part,
  );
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
  natural: { flexShrink: 0 },
  measure: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: kickerMeasureWidth,
    flexDirection: 'row',
    alignItems: 'flex-start',
    opacity: 0,
  },
});
