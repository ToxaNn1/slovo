import type { BadgeShape, BadgeTone, MascotState } from '@slovo/contracts';
import type { ShareCardBody, ShareCardContent } from '@slovo/core';
import { useEffect, useEffectEvent, useId, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Pattern, Polygon, Rect } from 'react-native-svg';

import { useMascotShown } from '../decor/MascotShown';
import { Mascot } from '../primitives/Mascot';
import { WeekDots } from '../primitives/WeekDots';
import {
  fitsHeight,
  shrinkStep,
  UnseenMeasure,
  useShrinkSteps,
  useTextFit,
  widthScale,
} from '../primitives/TextFit';
import { BadgeMark } from '../progress/BadgeMark';
import { useEdition } from '../providers/EditionProvider';
import { SchemeTokens, useTokens } from '../providers/TokensProvider';
import {
  badgeShareMark,
  halftone,
  headwordFace,
  roleHeadword,
  roleAt,
  shareCardDrawing,
  shareCardLayout,
  wedges,
  withAlpha,
  typeStyle,
  type Headword,
  type ShareCardFormat,
  type TypeRole,
  type Wedge,
  roleTextSize,
} from '../tokens';
import { useSettled } from './useSettled';

/**
 * A Share Card at the design's scale, in points, by format: the Story 270
 * wide and 480 tall, a true 9:16, and the Square 300 on each side. Every
 * size below is at this scale.
 */
export const SHARE_CARD = {
  story: { width: 270, height: 480 },
  square: { width: 300, height: 300 },
} as const satisfies Record<ShareCardFormat, { width: number; height: number }>;

/** A headline too long for its line even at half its size wraps between its words instead. */
const HEADLINE_FLOOR = 0.5;

/** What the Share Card draws: the content the Core built, and the watermark. */
export interface ShareCardProps {
  /** What the card shows, as the Core built it. */
  content: ShareCardContent;
  /** The watermark: the Edition's display name. */
  watermark: string;
  /** The Badge of a Badge's card: its poster mark over the title (board 10.7). */
  badge?: { shape: BadgeShape; tone: BadgeTone; symbol: string } | undefined;
}

/** The colours of the card in the current Theme: red in the light one, the dark ground in the dark one. */
interface Paint {
  ground: string;
  ink: string;
  /** The brand wedge and the labels. */
  mark: string;
  giant: string;
  dot: string;
  chip: string;
  footer: string;
  onFooter: string;
}

function usePaint(body: ShareCardBody): Paint {
  const { colors, colorScheme } = useTokens();
  // A week's card in the light Theme sits on cream: its many numbers read calmer
  // there, with red only in the brand wedge and the kicker (owner, 07.12).
  if (colorScheme === 'light' && body.kind === 'weeklyRecap') {
    return {
      ground: colors.background,
      ink: colors.ink,
      mark: colors.accent,
      giant: withAlpha(colors.accent, shareCardDrawing.giantAlpha),
      dot: withAlpha(colors.ink, shareCardDrawing.darkDotAlpha),
      chip: colors.surfaceSunken,
      footer: colors.ink,
      onFooter: colors.background,
    };
  }
  if (colorScheme === 'light') {
    return {
      ground: colors.accent,
      ink: colors.ink,
      mark: colors.ink,
      giant: withAlpha(colors.background, shareCardDrawing.giantAlpha),
      dot: halftone.dot,
      chip: withAlpha(colors.background, shareCardDrawing.chipAlpha.light),
      footer: colors.ink,
      onFooter: colors.background,
    };
  }
  return {
    ground: colors.background,
    ink: colors.ink,
    mark: colors.accent,
    giant: withAlpha(colors.accent, shareCardDrawing.giantAlpha),
    dot: withAlpha(colors.ink, shareCardDrawing.darkDotAlpha),
    chip: withAlpha(colors.ink, shareCardDrawing.chipAlpha.dark),
    footer: colors.surfaceSunken,
    onFooter: colors.ink,
  };
}

/**
 * The Share Card of what the Core built, in a format, `width` points wide, in
 * the app's current Theme, with no app chrome, as the design's share board
 * draws it: red under a halftone raster in the light Theme, the dark ground in
 * the dark one; the brand wedge and the kicker (the overline) on top; the
 * headline in the loud type, the reading text under it; a giant glyph of the
 * headline (its first letter, or its number) behind them off the right edge;
 * and a slanted footer band with the Mascot and the watermark. A Word's shows
 * the Lemma with Stress, the part of speech with gender and registers, and
 * the primary Definition; a Correction's «Так часто кажуть» over the
 * non-standard form struck through and «Українською краще» over the main
 * standard equivalent; an Idiom's its expression, its primary Definition and
 * a place name's «Походження» over its etymology; a Synonym Row's its
 * dominant, its meaning and its first members; a Tip's its title over its
 * forms; a Weekly Recap's its title and the week's numbers in chips; a
 * milestone's its title, headline and the Level's name. The card is laid out at its own
 * size, so it is sharp at any size, and its type keeps the design's
 * proportions whatever the reader's text size. A headline too wide for its
 * line shrinks to a floor and then wraps between its words, never inside one;
 * text too tall for the card shrinks until it fits; nothing is cut.
 * `onSettled` runs once the card is drawn at its final size, so it can be
 * shown only then.
 */
export function ShareCard(
  props: ShareCardProps & {
    format: ShareCardFormat;
    width: number;
    onSettled?: (() => void) | undefined;
  },
) {
  // A new Entry, week or format measures from the design's sizes again.
  return <FittedCard key={`${props.content.shows}-${props.format}`} {...props} />;
}

function FittedCard({
  content: { overline, label, body },
  watermark,
  badge,
  format,
  width,
  onSettled,
}: ShareCardProps & {
  format: ShareCardFormat;
  width: number;
  onSettled?: (() => void) | undefined;
}) {
  const tokens = useTokens();
  const { voice } = useEdition();
  const mascotShown = useMascotShown();
  const paint = usePaint(body);
  const layout = shareCardLayout[format];
  /** The design's points in this card's points. */
  const unit = width / SHARE_CARD[format].width;
  const [headlineSettled, setHeadlineSettled] = useState(false);
  // No floor: shrinking is all that keeps a long text whole on the card.
  const [textScale, reportText, textSettled] = useShrinkSteps(shrinkStep);
  useSettled(headlineSettled && textSettled, onSettled);
  const [room, setRoom] = useState<number>();
  const [measured, setMeasured] = useState<{ height: number; at: number }>();

  useEffect(() => {
    if (room !== undefined && measured !== undefined) {
      reportText(measured.at, fitsHeight(measured.height, room));
    }
  }, [room, measured, reportText]);

  /** A size of the design's text, shrunk with the rest of the text. */
  const text = (size: number) => size * unit * textScale;
  const headlineSize = isEntry(body) ? layout.type.entryHeadline : layout.type.headline;
  // A Correction shows two forms, not a headword, so its forms keep one font.
  const wordFont = isEntry(body) && body.kind !== 'correction' ? tokens.headword : roleHeadword;
  const headline = (value: string) => (
    <Headline
      value={value}
      wordFont={wordFont}
      size={headlineSize * unit}
      textScale={textScale}
      room={width - 2 * layout.padding.horizontal * unit}
      letterSpacing={shareCardDrawing.tracking.headline * unit}
      color={paint.ink}
      onSettled={() => {
        setHeadlineSettled(true);
      }}
    />
  );
  const glyph = giantGlyph(body);
  const mascotSize = layout.mascot * unit;

  return (
    <View
      testID="share-card"
      accessible
      accessibilityLabel={label}
      {...voice}
      style={[
        styles.card,
        {
          width,
          height: SHARE_CARD[format].height * unit,
          paddingHorizontal: layout.padding.horizontal * unit,
          paddingTop: layout.padding.vertical * unit,
          backgroundColor: paint.ground,
        },
      ]}
    >
      <Raster color={paint.dot} unit={unit} />
      {glyph !== undefined && (
        <Text
          {...roleTextSize('shareGiant')}
          testID="share-card-giant"
          numberOfLines={1}
          style={[
            typeStyle('shareGiant', tokens),
            styles.giant,
            {
              // A box wider than the card, so a wide glyph runs off it whole and never ends in «…».
              left: -width,
              right: layout.giant.right * giantScale(glyph) * unit,
              top: layout.giant.top * unit,
              ...roleAt('shareGiant', layout.giant.size * giantScale(glyph) * unit),
              letterSpacing: shareCardDrawing.tracking.giant * unit,
              color: paint.giant,
            },
          ]}
        >
          {glyph}
        </Text>
      )}
      <View style={styles.brand}>
        <Shape
          wedge={wedges.wedge}
          color={paint.mark}
          width={shareCardDrawing.brand.width * unit}
          height={shareCardDrawing.brand.height * unit}
        />
      </View>
      <View
        testID="share-card-room"
        onLayout={({ nativeEvent }) => {
          setRoom(nativeEvent.layout.height);
        }}
        style={[styles.room, { marginTop: layout.kickerTop * unit - layout.gap * unit }]}
      >
        <View
          testID="share-card-text"
          onLayout={({ nativeEvent }) => {
            setMeasured({ height: nativeEvent.layout.height, at: textScale });
          }}
          style={{ gap: text(layout.gap) }}
        >
          {overline !== undefined && (
            <Text
              {...roleTextSize('shareKicker')}
              style={[
                typeStyle('shareKicker', tokens),
                {
                  ...roleAt('shareKicker', text(layout.type.kicker)),
                  letterSpacing: shareCardDrawing.tracking.kicker * unit,
                  color: body.kind === 'weeklyRecap' ? paint.mark : paint.ink,
                },
              ]}
            >
              {overline}
            </Text>
          )}
          {badge !== undefined && body.kind === 'milestone' && (
            <BadgeMark
              testID="share-card-badge"
              shape={badge.shape}
              tone={badge.tone}
              symbol={badge.symbol}
              state={{ kind: 'earned', isNew: false }}
              size={badgeShareMark.side * unit}
            />
          )}
          <Blocks body={body} headline={headline} text={text} format={format} paint={paint} />
        </View>
      </View>
      <View
        testID="share-card-footer"
        style={[
          styles.footer,
          !mascotShown && styles.footerWithoutMascot,
          {
            // The band runs to the card's edges, past the card's own padding.
            marginHorizontal: -layout.padding.horizontal * unit,
            height: layout.footer * unit,
            paddingHorizontal: layout.padding.horizontal * unit,
            paddingBottom: layout.padding.vertical * unit,
          },
        ]}
      >
        <Shape
          wedge={wedges.rise}
          color={paint.footer}
          width={width}
          height={layout.footer * unit}
          style={StyleSheet.absoluteFill}
        />
        {mascotShown && (
          <View testID="share-card-mascot" style={{ width: mascotSize, height: mascotSize }}>
            <View
              style={[
                styles.mascot,
                { transform: [{ scale: mascotSize / shareCardDrawing.mascotBox }] },
              ]}
            >
              {/* The foot is dark in both Themes, so the figure is the dark Theme's: in the
                  light one's ink its horn and hat were lost on it (26.12). */}
              <SchemeTokens colorScheme="dark">
                <Mascot state={mascotState(body)} />
              </SchemeTokens>
            </View>
          </View>
        )}
        <Text
          {...roleTextSize('shareWatermark')}
          style={[
            typeStyle('shareWatermark', tokens),
            {
              ...roleAt('shareWatermark', layout.type.watermark * unit),
              color: paint.onFooter,
              opacity: shareCardDrawing.watermarkOpacity,
            },
          ]}
        >
          {watermark}
        </Text>
      </View>
    </View>
  );
}

/**
 * The headline at the card's text scale, on one line of `room` when half its
 * size or more fits there, else wrapped between its words, its widest word
 * whole. Both are measured first in an unseen copy, and the headline is hidden
 * until then: iOS breaks a word a hair wider than its line inside it.
 * `onSettled` runs once both are known.
 */
function Headline({
  value,
  wordFont,
  size,
  textScale,
  room,
  letterSpacing,
  color,
  onSettled,
}: {
  value: string;
  /** The font it is set, sized, tracked and measured in. */
  wordFont: Headword;
  /** Its size in this card's points before the font's own scale and any shrinking. */
  size: number;
  textScale: number;
  room: number;
  letterSpacing: number;
  color: string;
  onSettled: () => void;
}) {
  const tokens = useTokens();
  const measuredFor = `${value}|${String(size)}|${wordFont.family ?? ''}`;
  const line = useTextFit(measuredFor);
  const words = useTextFit(measuredFor);
  const settled = line.widest !== undefined && words.widest !== undefined;
  const tellSettled = useEffectEvent(onSettled);
  useEffect(() => {
    if (settled) tellSettled();
  }, [settled]);
  // Measured before the card's text scale, which narrows a line by its own share.
  const lineScale = widthScale(room, (line.widest ?? 0) * textScale);
  const wordScale = widthScale(room, (words.widest ?? 0) * textScale);
  const scale = lineScale >= HEADLINE_FLOOR ? lineScale : Math.min(HEADLINE_FLOOR, wordScale);
  // The tracking shrinks with the type, or small letters and words would run together.
  const look = (shrink: number) => [
    typeStyle('shareHeadline', tokens),
    headwordFace(wordFont),
    {
      ...roleAt('shareHeadline', size * wordFont.sizeScale * shrink),
      letterSpacing: letterSpacing * wordFont.trackingScale * shrink,
      color,
    },
  ];
  return (
    <View>
      <Text
        {...roleTextSize('shareHeadline')}
        testID="share-card-headline"
        style={[look(textScale * scale), !settled && styles.unsettled]}
      >
        {value}
      </Text>
      <UnseenMeasure>
        <Text
          {...roleTextSize('shareHeadline')}
          testID="share-card-headline-line"
          onTextLayout={line.onMeasureLayout}
          style={look(1)}
        >
          {value}
        </Text>
        <Text
          {...roleTextSize('shareHeadline')}
          testID="share-card-headline-words"
          onTextLayout={words.onMeasureLayout}
          style={look(1)}
        >
          {value.split(' ').join('\n')}
        </Text>
      </UnseenMeasure>
    </View>
  );
}

/** Whether the card shows an Entry, whose headline is the design's largest. */
function isEntry(body: ShareCardBody): boolean {
  return body.kind !== 'weeklyRecap' && body.kind !== 'milestone';
}

/** The Mascot's state on the card, as the share board picks it. */
function mascotState(body: ShareCardBody): MascotState {
  if (body.kind === 'milestone') return 'celebrates';
  if (body.kind === 'weeklyRecap') return 'happy';
  return 'shouts';
}

/**
 * The giant glyph behind the text: a milestone's number, or the first letter
 * of what the card names, without its Stress; none for a week.
 */
function giantGlyph(body: ShareCardBody): string | undefined {
  switch (body.kind) {
    case 'weeklyRecap':
      return undefined;
    case 'milestone':
      return /\d+/.exec(body.headline)?.[0] ?? firstLetter(body.headline);
    case 'word':
      return firstLetter(body.lemma);
    case 'idiom':
      return firstLetter(body.expression);
    case 'correction':
      return firstLetter(body.standardForm);
    case 'synonymRow':
      return firstLetter(body.dominant);
    case 'tip':
      return firstLetter(body.title);
  }
}

/** A letter or a digit stands at its full size; a longer number is scaled to keep its digits on the card. */
function giantScale(glyph: string): number {
  const { two, more } = shareCardDrawing.giantNumberScale;
  return glyph.length < 2 || !/\d/.test(glyph) ? 1 : glyph.length === 2 ? two : more;
}

function firstLetter(value: string): string | undefined {
  return /\p{L}/u.exec(value.normalize('NFD'))?.[0].normalize('NFC').toLocaleUpperCase();
}

/** The halftone raster over the whole card, at the card's scale. */
function Raster({ color, unit }: { color: string; unit: number }) {
  const id = `raster${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const cell = halftone.cell * unit;
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <Pattern id={id} width={cell} height={cell} patternUnits="userSpaceOnUse">
          <Circle cx={cell / 2} cy={cell / 2} r={halftone.radius * unit} fill={color} />
        </Pattern>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}

/** A wedge of the design filled with `color`, `width` by `height`. */
function Shape({
  wedge,
  color,
  width,
  height,
  style,
}: {
  wedge: Wedge;
  color: string;
  width: number;
  height: number;
  style?: object;
}) {
  return (
    <Svg width={width} height={height} viewBox="0 0 1 1" preserveAspectRatio="none" style={style}>
      <Polygon points={wedge.map(([x, y]) => `${String(x)},${String(y)}`).join(' ')} fill={color} />
    </Svg>
  );
}

/** What a block needs to draw its text at the card's scale. */
interface BlockProps {
  /** The headline (the Lemma, the main standard equivalent or the expression), shrinking to fit its line. */
  headline: (value: string) => ReactNode;
  /** A size of the design's text in this card's points. */
  text: (size: number) => number;
  format: ShareCardFormat;
  paint: Paint;
}

/** The body of one kind. */
type BodyOf<Kind extends ShareCardBody['kind']> = Extract<ShareCardBody, { kind: Kind }>;

/** The blocks of what the card shows. */
function Blocks({ body, ...props }: BlockProps & { body: ShareCardBody }) {
  switch (body.kind) {
    case 'word':
      return (
        <>
          {props.headline(body.lemma)}
          <Sub {...props} value={body.grammar} label />
          <Sub {...props} value={body.definition} />
        </>
      );
    case 'idiom':
      return (
        <>
          {props.headline(body.expression)}
          <Sub {...props} value={body.definition} />
          {body.etymology !== undefined && <Etymology {...props} value={body.etymology} />}
        </>
      );
    case 'correction':
      return (
        <Forms {...props} nonStandardForm={body.nonStandardForm} standardForm={body.standardForm} />
      );
    case 'synonymRow':
      return (
        <>
          {props.headline(body.dominant)}
          <Sub {...props} value={body.meaning} />
          <Sub {...props} value={body.members} label />
        </>
      );
    case 'tip':
      return (
        <>
          {props.headline(body.title)}
          <Forms
            {...props}
            nonStandardForm={body.nonStandardForm}
            standardForm={body.standardForm}
            small
          />
        </>
      );
    case 'weeklyRecap':
      return <WeeklyRecapBlocks card={body} {...props} />;
    case 'milestone':
      return (
        <>
          <Sub {...props} value={body.title} label />
          {props.headline(body.headline)}
          {body.detail !== undefined && <Sub {...props} value={body.detail} />}
        </>
      );
  }
}

/** Reading text under the headline, or with `label` a short line in the meta type. */
function Sub({
  value,
  text,
  format,
  paint,
  label = false,
  color,
  strike = false,
  size,
  oneLine = false,
}: Pick<BlockProps, 'text' | 'format' | 'paint'> & {
  value: string;
  label?: boolean;
  color?: string;
  strike?: boolean;
  size?: number;
  /** Keep the text on one line, shrinking it to fit, so a word never breaks. */
  oneLine?: boolean;
}) {
  const tokens = useTokens();
  const { type } = shareCardLayout[format];
  const fontSize = text(size ?? (label ? type.label : type.sub));
  const role: TypeRole = size !== undefined ? 'shareForm' : label ? 'shareLabel' : 'shareSub';
  return (
    <Text
      {...roleTextSize(role)}
      {...(oneLine && { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.6 })}
      style={[
        typeStyle(role, tokens),
        strike && styles.strike,
        {
          ...roleAt(role, fontSize),
          color: color ?? paint.ink,
          opacity: label || color !== undefined ? 1 : shareCardDrawing.subOpacity,
          textDecorationColor: paint.ink,
        },
      ]}
    >
      {value}
    </Text>
  );
}

/** A place name's «Походження» over its etymology. */
function Etymology({ value, ...props }: BlockProps & { value: string }) {
  const { strings } = useEdition();
  return (
    <View>
      <Sub {...props} value={strings.idiomCard.etymology} label color={props.paint.mark} />
      <Sub {...props} value={value} />
    </View>
  );
}

/**
 * «Так часто кажуть» over the non-standard form struck through, when there is
 * one, and «Українською краще» over the standard form: the headline, or with
 * `small` (a Tip's, under its title) the non-standard form's size.
 */
function Forms({
  nonStandardForm,
  standardForm,
  small = false,
  ...props
}: BlockProps & { nonStandardForm: string | undefined; standardForm: string; small?: boolean }) {
  const { strings } = useEdition();
  const { type } = shareCardLayout[props.format];
  return (
    <>
      {nonStandardForm !== undefined && (
        <View>
          <Sub {...props} value={strings.share.nonStandard} label />
          <Sub {...props} value={nonStandardForm} size={type.nonStandard} strike />
        </View>
      )}
      <View>
        <Sub {...props} value={strings.share.standard} label color={props.paint.mark} />
        {small ? (
          <Sub {...props} value={standardForm} size={type.nonStandard} />
        ) : (
          props.headline(standardForm)
        )}
      </View>
    </>
  );
}

/** A Weekly Recap's title and the week's numbers, each in a chip over its label. */
function WeeklyRecapBlocks({ card, ...props }: BlockProps & { card: BodyOf<'weeklyRecap'> }) {
  const tokens = useTokens();
  const { text, format, paint } = props;
  const { type, statBasis, gap } = shareCardLayout[format];
  return (
    <>
      {props.headline(card.title)}
      <View style={[styles.stats, { gap: text(gap) }]}>
        {card.numbers.map((number) => (
          <View
            key={number.label}
            style={{
              flexBasis: statBasis,
              flexGrow: 1,
              padding: text(shareCardDrawing.chipPadding),
              borderRadius: text(shareCardDrawing.chipRadius),
              backgroundColor: paint.chip,
            }}
          >
            {'weekDays' in number ? (
              <WeekDots
                days={number.weekDays}
                color={paint.ink}
                size={text(type.stat) * shareCardDrawing.weekDot}
                height={roleAt('shareStat', text(type.stat)).lineHeight}
              />
            ) : (
              <Text
                {...roleTextSize('shareStat')}
                style={[
                  typeStyle('shareStat', tokens),
                  {
                    ...roleAt('shareStat', text(type.stat)),
                    color: paint.ink,
                  },
                ]}
              >
                {number.count}
              </Text>
            )}
            <Sub {...props} value={number.label} label oneLine />
          </View>
        ))}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  card: { overflow: 'hidden' },
  giant: { position: 'absolute', textAlign: 'right' },
  brand: { flexDirection: 'row' },
  room: { flex: 1 },
  strike: { textDecorationLine: 'line-through' },
  stats: { flexDirection: 'row', flexWrap: 'wrap' },
  footer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  // Alone, the watermark keeps its place at the right.
  footerWithoutMascot: { justifyContent: 'flex-end' },
  unsettled: { opacity: 0 },
  mascot: { position: 'absolute', left: 0, bottom: 0, transformOrigin: 'left bottom' },
});
