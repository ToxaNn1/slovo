import { useEffect, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, Text, View, type TextLayoutEvent } from 'react-native';
import Svg, { Path, Polygon } from 'react-native-svg';

import { capitalised } from '../entries/capitalised';
import { shrinkStep, UnseenMeasure, useShrinkSteps } from '../primitives/TextFit';
import { Wedge } from '../primitives/Wedge';
import { useEdition } from '../providers/EditionProvider';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import {
  poster,
  posterFormats,
  roleAt,
  roleSize,
  roleTextSize,
  splashMotion,
  tightLineDrop,
  typeStyle,
  type PosterFormat,
  type TypeRole,
} from '../tokens';
import { brokenText, fitHeadline } from './poster-fit';
import { useSettled } from './useSettled';

/** How far a word role drawn at `size` moves down on iOS to sit where the board sets it. */
function dropAt(role: TypeRole, size: number) {
  const drop = Platform.OS === 'ios' ? tightLineDrop(role) : 0;
  return { transform: [{ translateY: (drop * size) / roleSize(role).fontSize }] };
}

/**
 * The poster of the redesign (board 15 Б) that every Share Card and wallpaper
 * is drawn as, `width` by `height`, in the current Theme: a chip with a quiet
 * line, the headline on a red slanted band, what `children` draws under it,
 * and the brand mark with the watermark. The headline is measured in an unseen
 * copy and set by `fitHeadline`; when even its smallest size leaves too little
 * room, the text under it shrinks. The content stays unseen until it has its
 * size; `onSettled` runs then.
 */
export function Poster({
  testID,
  label,
  format,
  width,
  height,
  chip,
  meta,
  headline,
  watermark,
  children,
  onSettled,
}: {
  testID: string;
  /** What VoiceOver reads of the picture. */
  label: string;
  format: PosterFormat;
  width: number;
  height: number;
  chip: string | undefined;
  meta: string | undefined;
  headline: string;
  watermark: string;
  /** Draws the text under the band, given a size of the board in this card's points; undefined for none. */
  children: ((text: (size: number) => number) => ReactNode) | undefined;
  onSettled?: (() => void) | undefined;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const key = useSchemeColors('light');
  const { voice } = useEdition();
  const layout = posterFormats[format];
  const unit = width / poster.width;
  const said = capitalised(headline, voice.accessibilityLanguage);
  const words = said.split(' ');

  const [scale, report, textSettled] = useShrinkSteps(shrinkStep);
  const [head, setHead] = useState<number>();
  const [body, setBody] = useState<{ height: number; at: number }>();
  const [line, setLine] = useState<number>();
  const [wordWidths, setWordWidths] = useState<readonly number[]>();
  const widths = (event: TextLayoutEvent) => event.nativeEvent.lines.map((each) => each.width);

  const { fontSize: roleFont, lineHeight: roleLine } = roleSize('posterHeadline');
  const measuredAt = roleFont * unit;
  const face = (size: number) => [
    typeStyle('posterHeadline', tokens),
    {
      ...roleAt('posterHeadline', tokens, size),
      letterSpacing: (typeStyle('posterHeadline', tokens).letterSpacing * size) / roleFont,
    },
  ];

  const side = poster.side * unit;
  const top = height * layout.top;
  const footTop = height * layout.foot - layout.mark.size * unit;
  const around = (poster.headGap + 2 * poster.band.padding) * unit;
  const text = children === undefined ? 0 : body && body.height + poster.textGap * unit;
  const room =
    head === undefined || text === undefined
      ? undefined
      : footTop - layout.footGap * unit - top - head - around - text;
  const total = wordWidths?.reduce((sum, each) => sum + each, 0) ?? 0;
  const fitted =
    room === undefined || line === undefined || wordWidths?.length !== words.length
      ? undefined
      : fitHeadline({
          measure: {
            words: wordWidths.map((each) => each / measuredAt),
            space: words.length < 2 ? 0 : (line - total) / (words.length - 1) / measuredAt,
          },
          room: { width: width - 2 * side, height: room },
          unit: unit,
          wordSize: layout.wordSize,
          lineHeight: roleLine / roleFont,
        });
  const at = children === undefined ? scale : body?.at;
  // With no text under it there is nothing to shrink.
  const fits = fitted === undefined ? undefined : fitted.fits || children === undefined;
  useEffect(() => {
    if (at !== undefined && fits !== undefined) report(at, fits);
  }, [at, fits, report]);
  const settled = fitted !== undefined && textSettled;
  const seen = useSettled(settled, onSettled);

  const size = fitted?.size ?? Math.min(...poster.phraseSizes) * unit;
  const lineCount = fitted?.lines.length ?? 1;
  const headlineHeight = (lineCount * size * roleLine) / roleFont;
  const bandHeight = headlineHeight + 2 * poster.band.padding * unit;
  const climb = (poster.band.slant * unit) / bandHeight;
  const free = room === undefined ? 0 : Math.max(0, room - headlineHeight);
  const broken = fitted === undefined ? said : brokenText(words, fitted.lines);
  const chipSize = roleSize('posterChip').fontSize * unit;
  const { bar, markBox } = poster;

  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel={label}
      {...voice}
      style={[styles.card, { width, height, backgroundColor: colors.background }]}
    >
      <View
        testID={`${testID}-content`}
        style={[
          styles.content,
          { left: side, right: side, top: top + free * layout.above },
          !seen && styles.unsettled,
        ]}
      >
        <View
          testID={`${testID}-head`}
          onLayout={({ nativeEvent }) => {
            setHead(nativeEvent.layout.height);
          }}
          style={[
            styles.head,
            { columnGap: poster.head.gap * unit, rowGap: poster.head.rowGap * unit },
          ]}
        >
          {chip !== undefined && (
            <View
              style={[
                styles.chip,
                {
                  marginLeft: poster.chip.inset * unit,
                  paddingVertical: poster.chip.vertical * unit,
                  paddingHorizontal: poster.chip.horizontal * unit,
                  backgroundColor: colors.ink,
                },
              ]}
            >
              <Text
                {...roleTextSize('posterChip')}
                style={[
                  typeStyle('posterChip', tokens),
                  roleAt('posterChip', tokens, chipSize),
                  dropAt('posterChip', chipSize),
                  {
                    letterSpacing: typeStyle('posterChip', tokens).letterSpacing * unit,
                    color: colors.background,
                  },
                ]}
              >
                {chip}
              </Text>
            </View>
          )}
          {meta !== undefined && (
            <Text
              {...roleTextSize('posterMeta')}
              style={[
                styles.meta,
                typeStyle('posterMeta', tokens),
                roleAt('posterMeta', tokens, roleSize('posterMeta').fontSize * unit),
                { color: colors.muted },
              ]}
            >
              {meta}
            </Text>
          )}
        </View>
        <View
          style={{
            marginTop: poster.headGap * unit,
            marginHorizontal: -side,
            paddingHorizontal: side,
            paddingVertical: poster.band.padding * unit,
          }}
        >
          <Wedge
            testID={`${testID}-band`}
            points={[
              [0, climb],
              [1, 0],
              [1, 1 - climb],
              [0, 1],
            ]}
            color={colors.accent}
            width={width}
            height={bandHeight}
            style={styles.band}
          />
          <Text
            {...roleTextSize('posterHeadline')}
            testID={`${testID}-headline`}
            style={[
              face(size),
              dropAt('posterHeadline', size),
              // The lines are broken already: the box runs on to the card's edge, so
              // Android, which rounds each letter to whole pixels, breaks no word.
              { color: colors.onAccent, marginRight: -side },
            ]}
          >
            {broken}
          </Text>
        </View>
        {children !== undefined && (
          <View
            testID={`${testID}-text`}
            onLayout={({ nativeEvent }) => {
              setBody({ height: nativeEvent.layout.height, at: scale });
            }}
            style={{ marginTop: poster.textGap * unit, gap: poster.blockGap * unit * scale }}
          >
            {children((each) => each * unit * scale)}
          </View>
        )}
        <UnseenMeasure>
          <Text
            {...roleTextSize('posterHeadline')}
            testID={`${testID}-headline-line`}
            onTextLayout={(event) => {
              setLine(Math.max(0, ...widths(event)));
            }}
            style={face(measuredAt)}
          >
            {said}
          </Text>
          <Text
            {...roleTextSize('posterHeadline')}
            testID={`${testID}-headline-words`}
            onTextLayout={(event) => {
              setWordWidths(widths(event));
            }}
            style={face(measuredAt)}
          >
            {words.join('\n')}
          </Text>
        </UnseenMeasure>
      </View>
      <View
        testID={`${testID}-footer`}
        style={[
          styles.foot,
          { left: side, right: side, top: footTop, height: layout.mark.size * unit },
        ]}
      >
        <View style={[styles.brand, { gap: layout.mark.gap * unit }]}>
          <Svg
            width={layout.mark.size * unit}
            height={layout.mark.size * unit}
            viewBox={`0 0 ${String(markBox)} ${String(markBox)}`}
          >
            <Polygon points={splashMotion.wedge.points} fill={colors.accent} />
            <Path
              d={splashMotion.s.path}
              fill="none"
              stroke={key.background}
              strokeWidth={splashMotion.s.stroke}
            />
          </Svg>
          <Text
            {...roleTextSize('posterWatermark')}
            style={[
              typeStyle('posterWatermark', tokens),
              roleAt('posterWatermark', tokens, layout.mark.watermark * unit),
              dropAt('posterWatermark', layout.mark.watermark * unit),
              {
                letterSpacing:
                  (typeStyle('posterWatermark', tokens).letterSpacing *
                    layout.mark.watermark *
                    unit) /
                  roleSize('posterWatermark').fontSize,
                color: colors.ink,
              },
            ]}
          >
            {watermark}
          </Text>
        </View>
        <Wedge
          points={[
            [bar.lean / bar.width, 0],
            [1, 0],
            [1 - bar.lean / bar.width, 1],
            [0, 1],
          ]}
          color={colors.accent}
          width={bar.width * unit}
          height={bar.height * unit}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { overflow: 'hidden' },
  content: { position: 'absolute' },
  unsettled: { opacity: 0 },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  chip: { transform: [{ skewX: poster.chip.skew }], maxWidth: '100%' },
  meta: { flexShrink: 1 },
  band: { position: 'absolute', top: 0, left: 0 },
  foot: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brand: { flexDirection: 'row', alignItems: 'center' },
});
