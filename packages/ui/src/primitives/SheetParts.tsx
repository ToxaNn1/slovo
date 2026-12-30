import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useEdition } from '../providers/EditionProvider';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import { space, typeStyle, roleTextSize } from '../tokens';
import { fontPixelsPerPoint, shrunkFontSize, UnseenMeasure, useTextFit } from './TextFit';

/** How far a one-line title shrinks to stay whole before it ends in «…». */
const ONE_LINE_LEAST = 0.5;

/** The title band's padding above and below, and how far it reaches left of the sheet's edge, from the design. */
const TITLE_BAND = { vertical: 10, outset: 2 };

/** The title's turn, from the design: along the sheet's slanted top. */
const TITLE_TURN_DEGREES = 4.4;
const TITLE_TURN = `-${String(TITLE_TURN_DEGREES)}deg`;
/** How far the turn lifts the band's right end per point of its width. */
const TITLE_LIFT = Math.tan((TITLE_TURN_DEGREES * Math.PI) / 180);

/**
 * The title of a bottom sheet, the first thing in it: the design's black band
 * turned along the slanted top, cream capitals in the word family on the key
 * ink in both Themes, read as a header. A word wider than the band shrinks
 * the title until it fits, never breaking inside it (07.12 pass: «Людиноненав /
 * исницькі»). A one-line title (`oneLine`) is measured whole and
 * shrinks until it fits its line, down to half its size, and only then ends
 * in «…», as board 09 keeps its plate on one line. The size is set here, not
 * by the native shrink: Android wrapped the phrase and cut its second line
 * (#2868).
 * A `theme` plate takes the Theme's own ink, cream in the dark one (board 10A).
 */
export function SheetTitle({
  children,
  oneLine = false,
  plate = 'key',
  testID,
}: {
  children: string;
  oneLine?: boolean;
  /** What the band is inked in: the key ink in both Themes, or the Theme's own. */
  plate?: 'key' | 'theme';
  testID?: string | undefined;
}) {
  const tokens = useTokens();
  const key = useSchemeColors('light');
  const band = plate === 'key' ? key : tokens.colors;
  const { voice } = useEdition();
  // The turn about the left end lifts the right end above the band's own place, and a
  // scrolling sheet cut a long title's off (owner 16.11): the band keeps that room above it.
  const [lift, setLift] = useState(0);
  // The room is the sheet's full width less the band's padding, never the band's own width:
  // the band hugs its text, so a shrunk title would narrow it and shrink once more.
  const { room, scale, onRoomLayout, onMeasureLayout } = useTextFit(children);
  const type = typeStyle('sheetTitle', tokens);
  const ratio = room === undefined ? 1 : Math.max(oneLine ? ONE_LINE_LEAST : 0, scale ?? 1);
  const sized = {
    fontSize: shrunkFontSize(type.fontSize, ratio, fontPixelsPerPoint(roleTextSize('sheetTitle'))),
    lineHeight: type.lineHeight * ratio,
    letterSpacing: type.letterSpacing * ratio,
  };
  return (
    <View
      onLayout={(event) => {
        const { width } = event.nativeEvent.layout;
        onRoomLayout({
          ...event,
          nativeEvent: { layout: { ...event.nativeEvent.layout, width: width - BAND_ROOM } },
        });
      }}
    >
      <Text
        {...roleTextSize('sheetTitle')}
        accessibilityRole="header"
        onLayout={({ nativeEvent }) => {
          setLift(nativeEvent.layout.width * TITLE_LIFT);
        }}
        {...voice}
        testID={testID}
        numberOfLines={oneLine ? 1 : undefined}
        ellipsizeMode="tail"
        style={[
          type,
          sized,
          styles.title,
          { color: band.background, backgroundColor: band.ink, marginTop: lift },
          scale === undefined ? styles.hidden : undefined,
        ]}
      >
        {children}
      </Text>
      {/* At full size, every word on its own line, so the widest one sets the scale; a
          one-line title as the one line it must fit. */}
      <UnseenMeasure>
        <Text
          {...roleTextSize('sheetTitle')}
          testID={testID === undefined ? undefined : `${testID}-words`}
          onTextLayout={onMeasureLayout}
          style={type}
        >
          {oneLine ? children : children.split(' ').join('\n')}
        </Text>
      </UnseenMeasure>
    </View>
  );
}

/** The band's own padding and its outset: the sheet's width less these is the title's line. */
const BAND_ROOM = 2 * space[4] - TITLE_BAND.outset;

const styles = StyleSheet.create({
  hidden: { opacity: 0 },
  title: {
    alignSelf: 'flex-start',
    marginLeft: -TITLE_BAND.outset,
    // The band's own top padding holds the capitals' marks, so the line
    // takes none of the role's room.
    paddingTop: TITLE_BAND.vertical,
    paddingBottom: TITLE_BAND.vertical,
    paddingHorizontal: space[4],
    transform: [{ rotate: TITLE_TURN }],
    transformOrigin: 'left',
  },
});
