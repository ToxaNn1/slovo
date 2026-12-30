import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';

import { CategoryPicture } from '../categories/CategoryPicture';
import { RowChevron } from '../primitives/RowChevron';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { useEdition } from '../providers/EditionProvider';
import { useTapped } from '../providers/TapsProvider';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import {
  minTouchTarget,
  mixScreenDrawing,
  offsetShadow,
  pressedFade,
  roleTextSize,
  typeStyle,
} from '../tokens';

const { cover } = mixScreenDrawing;

/** The lines a cover's name takes, the room every cover of a group keeps. */
const NAME_LINES = 2;

/**
 * A cover's ground: the sunken surface, red, ink, or `quiet`, the light ink
 * of a quiet Category.
 */
export type MixCoverTone = 'tile' | 'red' | 'ink' | 'quiet';

/**
 * A Category's cover on «Мої Теми» (mock-up А, owner 28.12): the Category's
 * drawing (`CategoryPicture`) over a red halftone spot, a check box in
 * the corner, its name under the picture in a box of two lines, so the
 * covers of a group are one height, and at its foot the strip `words`. A
 * Category without a drawing shows a blank card. While the Category is out of
 * the Mix the picture turns grey and fades, its name is muted and the box
 * empties. A press on the picture or the name turns the Category on or off;
 * the strip alone opens it. VoiceOver reads the two as a checkbox of the
 * Category's name and a button, `wordsLabel`. The `kept` cover, the last
 * Category in the Mix, still takes the press, so the caller can say why it
 * stays, is not dimmed and reads its hint to VoiceOver. The part under the
 * finger fades and nothing moves, so Reduce Motion changes nothing.
 * `size` is the group's: big covers in two columns, small ones in three.
 */
export const MixCategoryCover = memo(function MixCategoryCover({
  name,
  categoryId,
  tone,
  size,
  on,
  kept = false,
  keptHint,
  words,
  wordsLabel,
  onOpen,
  onToggle,
  testID,
}: {
  name: string;
  /** The Category, whose drawing the cover shows. */
  categoryId: string;
  tone: MixCoverTone;
  size: 'two' | 'three';
  on: boolean;
  /** The last Category in the Mix: a press can't take it out, and `keptHint` says why. */
  kept?: boolean;
  keptHint?: string;
  /** The strip's text. */
  words: string;
  /** What VoiceOver reads for the strip: its text and the Category's name. */
  wordsLabel: string;
  /** Opens the Category's screen. */
  onOpen: () => void;
  /** Asks to take the Category out of the Mix or put it in, a `kept` one's too. */
  onToggle: () => void;
  /** The strip's own id, as the analytics name an opened Category; the checkbox adds `-toggle`. */
  testID: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const light = useSchemeColors('light');
  const box = cover[size];
  // The board's ink ground is the same dark in both Themes, as the red one is the same red.
  const ground = {
    tile: colors.surfaceSunken,
    red: colors.accent,
    ink: light.ink,
    quiet: light.ink,
  }[on ? tone : 'tile'];
  // On a red cover the red box would melt into the ground: its mark is black, the tick light (owner, 30.11).
  const mark =
    tone === 'red'
      ? { box: light.ink, tick: light.background }
      : { box: colors.accent, tick: colors.onAccent };
  const nameRole = size === 'two' ? 'mixCoverName' : 'mixCoverNameSmall';
  const nameType = typeStyle(nameRole, tokens);
  const toggleId = `${testID}-toggle`;
  const toggle = useTapped(toggleId, onToggle);
  const open = useTapped(testID, onOpen);
  return (
    <View style={styles.tile}>
      <View style={[styles.edge, { backgroundColor: colors.tileEdge }]} />
      <View style={[styles.face, { backgroundColor: colors.tile }]}>
        <Pressable
          testID={toggleId}
          accessibilityRole="checkbox"
          accessibilityLabel={name}
          {...voice}
          // The last Category keeps its bright look (owner, 30.11) and its tap, which
          // says why it stays (app pass 06.12): a disabled state would drop the tap.
          accessibilityHint={kept ? keptHint : undefined}
          accessibilityState={{ checked: on }}
          onPress={toggle}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <View
            style={[
              styles.picture,
              { height: box.height, backgroundColor: ground, opacity: on ? 1 : cover.offAlpha },
            ]}
          >
            <CategoryPicture categoryId={categoryId} grey={!on} idPrefix={testID} />
            <View
              testID={`${testID}-check`}
              style={[
                styles.check,
                // The ink edge keeps a picked box apart from a red ball of the picture behind it (app pass 06.12).
                {
                  backgroundColor: on ? mark.box : cover.check.emptyFill,
                  borderWidth: cover.check.border,
                  borderColor: light.ink,
                },
              ]}
            >
              {on && (
                <Svg
                  width={cover.check.mark.width}
                  height={cover.check.mark.height}
                  viewBox="0 0 26 22"
                >
                  <Polygon points="0,12 4,8 10,14 22,0 26,4 10,22" fill={mark.tick} />
                </Svg>
              )}
            </View>
          </View>
          <View
            style={[
              styles.name,
              {
                borderTopColor: colors.ink,
                paddingHorizontal: box.name.x,
                paddingTop: box.name.top,
                paddingBottom: box.name.bottom,
                minHeight:
                  cover.nameRule + box.name.top + 2 * nameType.lineHeight + box.name.bottom,
              },
            ]}
          >
            {/* The covers of a group keep one height, so the name stops growing at 1.3×; a word
              wider than a narrow cover («Розстріляна» in three columns) shrinks, never breaks. */}
            <WholeWordsText
              {...voice}
              lines={NAME_LINES}
              {...roleTextSize(nameRole)}
              text={name}
              typeRole={nameRole}
              style={[nameType, { color: on ? colors.ink : colors.muted }]}
            />
          </View>
        </Pressable>
        {/* Beside the checkbox, not in it: iOS hides a control's children from VoiceOver. */}
        <Pressable
          testID={testID}
          accessibilityRole="button"
          accessibilityLabel={wordsLabel}
          {...voice}
          onPress={open}
          style={({ pressed }) => [
            styles.strip,
            { borderTopColor: colors.line, paddingHorizontal: box.name.x },
            pressed && styles.pressed,
          ]}
        >
          <Text
            {...voice}
            {...roleTextSize('headerAction')}
            numberOfLines={1}
            style={[typeStyle('headerAction', tokens), styles.words, { color: colors.ink }]}
          >
            {words}
          </Text>
          <RowChevron tone="ink" />
        </Pressable>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  tile: { paddingBottom: offsetShadow.rest.depth },
  edge: {
    position: 'absolute',
    top: offsetShadow.rest.depth,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: cover.radius,
  },
  face: { overflow: 'hidden', borderRadius: cover.radius },
  pressed: { opacity: pressedFade },
  picture: { overflow: 'hidden' },
  check: {
    position: 'absolute',
    top: cover.check.inset,
    right: cover.check.inset,
    width: cover.check.side,
    height: cover.check.side,
    borderRadius: cover.check.radius,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { borderTopWidth: cover.nameRule },
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: minTouchTarget,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  words: { flexShrink: 1 },
});
