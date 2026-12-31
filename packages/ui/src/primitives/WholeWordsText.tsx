import type { TextRange } from '@slovo/core';
import { useState } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextProps,
  type TextStyle,
} from 'react-native';

import { WholeLinesText } from './WholeLines';
import { shortWordsHeld } from './unwidowed';
import {
  fontPixelsPerPoint,
  shrunkFontSize,
  UnseenMeasure,
  useTextFit,
  useWaitingText,
} from './TextFit';
import { useTitleFactor, type TextSize } from '../providers/FontSizeProvider';
import { clearMarks, FallingMarks, withMarks, type FallingMarksOf } from './FallingMarks';
import { FlyingText, type FlyingTextOf } from './FlyingText';
import { useTokens } from '../providers/TokensProvider';
import {
  capitalMarkRoom,
  descentStyle,
  roleSize,
  titleScale,
  trackingScale,
  typeRoles,
  type TypeRole,
} from '../tokens';

/** How far a single word still too wide at the smallest step of the scale may shrink to fit its line. */
const FLOOR_SHRINK = 0.7;

/** How far any other text with `lines` may shrink to fit them. */
const LINES_SHRINK = 0.5;

/**
 * Large text that wraps between words and never inside one. On iOS,
 * `adjustsFontSizeToFit` shrinks text only when it runs past its lines, and a
 * word wider than the line is broken inside it, which still fits, so the text
 * keeps its size and the word splits. Here the widest word is measured first.
 * A card's title (`stepped`) is tried at `size`, then at each lower
 * step of `titleScale` (grown as the Lemma is at the user's text size), and
 * drawn at the largest step at which its widest word fits the line and the
 * whole text its lines. A phrase too long even at the smallest step is drawn
 * there on as many lines as it takes: iOS ignores `minimumFontScale` and would
 * shrink it to a few points (26.12). A single word too wide even there shrinks,
 * down to 0.7 of it, and with `ellipsis` ends in «…» if it still does not
 * fit. Any other text is drawn just small enough for its widest word to fit a
 * line, and with `lines` shrinks down to half its size rather than run past
 * them. `lines` is the rule for an Entry card's title: a phrase takes at most
 * that many lines above the smallest step, a single word one.
 * A `highlight` draws one stretch of the text in a style of its own, or
 * `falling` lets the text's marks fall into place over it, and `stressed`
 * sets the letters a mark sits on, with the mark, in a style of their own. `flying` lets it
 * fly into place over it as one. The text sets its own top
 * padding and margin: the room its `typeRole`'s capital marks need at the size
 * it is drawn at.
 */
export function WholeWordsText({
  text: raw,
  typeRole,
  size = roleSize(typeRole),
  tracking: roleTracking = typeRoles[typeRole].letterSpacing / typeRoles[typeRole].size,
  style,
  highlight,
  falling,
  stressed,
  flying,
  lines,
  stepped = false,
  ellipsis = false,
  leastScale,
  sharedWords,
  hyphenBreaks = false,
  numbersHeld = true,
  ...given
}: Omit<TextProps, 'children' | 'style' | 'ellipsizeMode'> & {
  text: string;
  /**
   * Whether a hyphenated compound, «Слова-хамелеони», may break after its hyphen, as a tile's
   * name does, rather than shrink to fit whole on one line (QA 10.12). A Lemma keeps it whole.
   */
  hyphenBreaks?: boolean | undefined;
  /** Whether a number stays on the line of the word after it (`shortWordsHeld`). */
  numbersHeld?: boolean | undefined;
  /** The most lines a phrase takes, a stepped one above its smallest step; a single word takes one. */
  lines?: number | undefined;
  /**
   * Whether the text is a card's title, drawn at a step of `titleScale`;
   * any other text too wide for its line shrinks just enough for its widest word.
   */
  stepped?: boolean | undefined;
  /** Whether a single word that does not fit even shrunk at the smallest step ends in «…». */
  ellipsis?: boolean | undefined;
  /**
   * The least share of its size a phrase off the scale shrinks to for its `lines`: one too long
   * for them there ends in «…» on the last, rather than shrink out of reading. Its widest word
   * always fits its line whole, even below it.
   */
  leastScale?: number | undefined;
  /**
   * The words of every text that shares this one's size, as the labels of a row of tiles: the
   * widest of them sets the size, so each text is drawn at the same size (app pass 07.12).
   */
  sharedWords?: readonly string[] | undefined;
  /** The type role the text is set in. */
  typeRole: TypeRole;
  /** The size to start from, the largest it is drawn at: the role's own unless given. */
  size?: TextSize | undefined;
  /** The letter spacing as a share of the font size, the role's own unless given; a Word Font keeps its share of it. */
  tracking?: number | undefined;
  /** Everything but the size and letter spacing: colour, font and weight. */
  style: StyleProp<TextStyle>;
  /** The text flying into place over it, which is drawn clear meanwhile. */
  flying?: FlyingTextOf | undefined;
} & (
    | {
        /** A stretch of the text to mark, and how it looks on top of `style`. */
        highlight?: { readonly range: TextRange; readonly style: StyleProp<TextStyle> } | undefined;
        falling?: never;
        stressed?: never;
      }
    | {
        highlight?: never;
        /** Marks that fall into place over the text, which leaves them clear meanwhile. */
        falling: FallingMarksOf | undefined;
        /** A mark of the text, and how the letters it sits on look with it, on top of `style`. */
        stressed?: { readonly mark: string; readonly style: StyleProp<TextStyle> } | undefined;
      }
  )) {
  // A one-letter word is held to the next one, so «Людина і / тіло» never leaves it at a line's end (QA 10.12).
  const text = shortWordsHeld(raw, numbersHeld);
  const tokens = useTokens();
  const family = tokens.fontFamilies[typeRoles[typeRole].family];
  const factor = useTitleFactor();
  const tracking = roleTracking * trackingScale(typeRole, tokens);
  // A compound may break after its hyphen, as iOS breaks it: each part counts as a word.
  const words = hyphenBreaks
    ? text.split(' ').flatMap((word) => word.replace(/-(?=\p{L})/gu, '-\n').split('\n'))
    : text.split(' ');
  const phrase = words.length > 1;
  // The sizes a stepped text tries, largest first: the start size, then every lower step of the scale.
  const steps = stepped
    ? [
        size.fontSize,
        ...titleScale.map((step) => step * factor).filter((step) => step < size.fontSize - 0.01),
      ]
    : [size.fontSize];
  const floor = steps.length - 1;
  // The words measured for the size: the text's own, or those of the texts sharing its size.
  const measured = sharedWords ?? words;
  // The measure counts for what it is taken of and nothing more: iOS reports it again only when
  // that changes, so a text that changes among the same shared words keeps it (release look 29.12).
  const measureKey = [
    size.fontSize,
    typeof family === 'object' ? family.files[0]?.family : family,
    measured.join(' '),
  ].join('|');
  // The step tried counts only for the text, start size and lines it was tried for.
  const fitKey = [text, lines ?? '', measureKey].join('|');
  const [fit, setFit] = useState({ key: fitKey, step: 0 });
  const step = fit.key === fitKey ? fit.step : 0;
  const triedAt = [fitKey, step].join('|');
  // The line's width, and the widest word as measured at the size tried.
  // A text off the scale measures its words at its full size at every step, so their width holds.
  const {
    room: lineWidth,
    widest,
    scale,
    onRoomLayout,
    onMeasureLayout,
  } = useTextFit(stepped ? [measureKey, step].join('|') : measureKey);
  const [lineCount, setLineCount] = useState<{ at: string; count: number }>();
  // A phrase with `lines`, stepped or with a least scale, must also fit them; a single word fits
  // its one line when it fits the width.
  const floored = leastScale !== undefined && !stepped;
  const maxLines = (stepped || floored) && lines !== undefined && phrase ? lines : undefined;
  // A word that fits keeps the size: in a view that hugs the text, a smaller size would narrow
  // the view and shrink it again.
  const wordFits =
    widest === undefined || lineWidth === undefined ? undefined : widest <= lineWidth;
  const linesFit =
    maxLines === undefined
      ? true
      : lineCount?.at === [triedAt, lineWidth ?? ''].join('|')
        ? lineCount.count <= maxLines
        : undefined;
  const fits =
    wordFits === false || linesFit === false
      ? false
      : wordFits === undefined || linesFit === undefined
        ? undefined
        : true;
  // A word's width grows with its size, so one measure tells the step its widest word fits at:
  // the text jumps there and is measured once more, rather than tried at every step between
  // (27.11 pass: a long title stayed hidden for a pass per step). The guess errs a point
  // large, and a step it got wrong is tried on from.
  const nextStep = () => {
    if (wordFits !== false || widest === undefined || lineWidth === undefined) return step + 1;
    const at = steps[step] ?? size.fontSize;
    const fitting = steps.findIndex(
      (candidate, index) => index > step && (widest * candidate) / at <= lineWidth + 1,
    );
    return fitting === -1 ? floor : fitting;
  };
  if (stepped && fits === false && step < floor) setFit({ key: fitKey, step: nextStep() });
  // A phrase with a least scale too long for its lines at its widest word's size is tried once
  // more at that scale, when it is smaller: iOS ignores `minimumFontScale` and would shrink it to a
  // few points (07.12 pass). Its widest word always fits whole.
  const wordRatio = scale ?? 1;
  const floorBelow = leastScale !== undefined && wordRatio > leastScale;
  if (floored && linesFit === false && step === 0 && floorBelow) setFit({ key: fitKey, step: 1 });
  const atFloor = stepped && fits === false && step >= floor;
  const settled = floored
    ? wordFits !== undefined &&
      (linesFit === true || (linesFit === false && (step > 0 || !floorBelow)))
    : fits === true || (fits === false && (!stepped || step >= floor));
  useWaitingText(!settled);
  const stepRatio = (steps[step] ?? size.fontSize) / size.fontSize;
  // A phrase too big at the smallest step takes the lines it needs there.
  const freed = atFloor && phrase;
  // A text off the scale too wide for its line, or such a phrase, shrinks just enough for its widest word.
  const ratio = stepped
    ? stepRatio * (freed ? wordRatio : 1)
    : floored && step > 0 && floorBelow
      ? leastScale
      : wordRatio;

  const props = {
    ...given,
    ...(floored
      ? // No native shrink: iOS would ignore the least scale. The scale is set here, and what
        // still runs past the lines ends in «…».
        { numberOfLines: phrase ? (lines ?? words.length) : 1 }
      : freed || (lines === undefined && !atFloor)
        ? {}
        : {
            numberOfLines: phrase ? (lines ?? words.length) : 1,
            adjustsFontSizeToFit: true,
            minimumFontScale: stepped ? FLOOR_SHRINK : LINES_SHRINK,
          }),
    ...(ellipsis || floored ? { ellipsizeMode: 'tail' as const } : {}),
  };
  const pixelsPerPoint = fontPixelsPerPoint(props);
  const sized = (at: number) => {
    const drawn = {
      fontSize: shrunkFontSize(size.fontSize, at, pixelsPerPoint),
      lineHeight: size.lineHeight * at,
    };
    const room = capitalMarkRoom(typeRole, tokens, drawn);
    return {
      ...drawn,
      letterSpacing: drawn.fontSize * tracking,
      paddingTop: room,
      marginTop: 0 - room,
      ...descentStyle(typeRole, drawn),
    };
  };

  // Hidden until it fits, so a word never shows split or too big for a frame.
  const textStyle = [style, sized(ratio), !settled && styles.hidden];
  const textProps = {
    numberOfLines: props.numberOfLines,
    adjustsFontSizeToFit: props.adjustsFontSizeToFit,
    minimumFontScale: props.minimumFontScale,
    allowFontScaling: props.allowFontScaling,
    maxFontSizeMultiplier: props.maxFontSizeMultiplier,
  };

  // On Android a mark drawn apart from its letter would stand after it (#2861), so the marks stay
  // in place there and do not fall.
  const falls = Platform.OS === 'android' ? undefined : falling;
  // Android breaks no line after a hyphen before a letter, as iOS does: a zero-width space there
  // lets it (#2869), or «Слова-хамелеони» broke inside its second word.
  const broken =
    hyphenBreaks && Platform.OS === 'android' ? text.replace(/-(?=\p{L})/gu, '-\u200B') : text;
  // The text as drawn: marks that fall on their own left clear, stressed letters in their style.
  // Under a flying text every part is clear: a stressed letter in its own colour stood in place
  // while the flying Lemma brought a second one (owner's video, 26.12).
  const partsOver = (over: StyleProp<TextStyle>) =>
    falls !== undefined ? (
      withMarks(text, falls.mark, clearMarks, [stressed?.style, over])
    ) : falling !== undefined && stressed === undefined ? (
      text
    ) : stressed !== undefined ? (
      withMarks(text, stressed.mark, [stressed.style, over], [stressed.style, over])
    ) : highlight === undefined ? (
      broken
    ) : (
      <>
        {text.slice(0, highlight.range.start)}
        <Text style={[highlight.style, over]}>
          {text.slice(highlight.range.start, highlight.range.end)}
        </Text>
        {text.slice(highlight.range.end)}
      </>
    );
  const shown = partsOver(undefined);

  return (
    <View onLayout={onRoomLayout}>
      <WholeLinesText
        {...props}
        style={flying === undefined ? textStyle : [textStyle, styles.clear]}
      >
        {flying === undefined ? shown : partsOver(styles.clear)}
      </WholeLinesText>
      {falls === undefined ? null : (
        <FallingMarks
          text={text}
          falling={falls}
          fontSize={size.fontSize * ratio}
          textProps={textProps}
          style={textStyle}
          markStyle={stressed?.style}
          testID={props.testID === undefined ? undefined : `${props.testID}-falling`}
        />
      )}
      {flying === undefined ? null : (
        <FlyingText
          flying={flying}
          textProps={textProps}
          style={textStyle}
          testID={props.testID === undefined ? undefined : `${props.testID}-flying`}
        >
          {shown}
        </FlyingText>
      )}
      {/* Every word on its own line, wide enough that none of them wraps, at the size tried. */}
      <UnseenMeasure>
        <Text
          testID={props.testID === undefined ? undefined : `${props.testID}-words`}
          // Scaled like the text itself, or a growth cap would leave the word measured too wide.
          allowFontScaling={props.allowFontScaling}
          maxFontSizeMultiplier={props.maxFontSizeMultiplier}
          onTextLayout={onMeasureLayout}
          style={[style, sized(stepped ? stepRatio : 1)]}
        >
          {measured.join('\n')}
        </Text>
      </UnseenMeasure>
      {/* The whole text on the line's width at the size tried, to count its lines. */}
      {maxLines === undefined || lineWidth === undefined ? null : (
        <UnseenMeasure width={lineWidth}>
          <Text
            testID={props.testID === undefined ? undefined : `${props.testID}-lines`}
            allowFontScaling={props.allowFontScaling}
            maxFontSizeMultiplier={props.maxFontSizeMultiplier}
            onTextLayout={(event) => {
              setLineCount({
                at: [triedAt, lineWidth].join('|'),
                count: event.nativeEvent.lines.length,
              });
            }}
            style={[style, sized(stepped ? stepRatio : ratio)]}
          >
            {broken}
          </Text>
        </UnseenMeasure>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  hidden: { opacity: 0 },
  clear: { color: 'transparent' },
});
