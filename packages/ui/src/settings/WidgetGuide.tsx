'use no memo';
// Reanimated code: the React Compiler skips this module.

import { useEffect } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import { useEdition } from '../providers/EditionProvider';
import { guideStep, space, typeStyle, widgetDrawing, withAlpha, roleTextSize } from '../tokens';
import { WidgetLook, InvertedTokens, useTokens } from '../providers/TokensProvider';
import { useReduceMotionKnown } from '../providers/useReduceMotion';
import { ActionIcon, HEART_ICON } from '../primitives/ActionTile';
import { Icon } from '../primitives/Icon';

/** One numbered step of a guide: its number in a square, what to do and, when it has one, a hint under it. */
function GuideStep({
  number,
  title,
  hint,
  last,
  testID,
}: {
  number: number;
  title: string;
  hint?: string | undefined;
  /** The last step has no line under it. */
  last?: boolean;
  testID?: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel={
        hint === undefined ? `${String(number)}. ${title}` : `${String(number)}. ${title}. ${hint}`
      }
      {...voice}
      style={[styles.step, !last && { borderBottomColor: colors.line, borderBottomWidth: 1 }]}
    >
      <View style={[styles.badge, { backgroundColor: colors.accent }]}>
        <Text
          {...roleTextSize('guideNumber')}
          style={[typeStyle('guideNumber', tokens), { color: colors.background }]}
        >
          {number}
        </Text>
      </View>
      <View style={styles.stepText}>
        <Text
          {...roleTextSize('guideTitle')}
          style={[typeStyle('guideTitle', tokens), { color: colors.ink }]}
        >
          {title}
        </Text>
        {hint !== undefined && (
          <Text
            {...roleTextSize('widgetGuideSub')}
            style={[typeStyle('widgetGuideSub', tokens), { color: colors.muted }]}
          >
            {hint}
          </Text>
        )}
      </View>
    </View>
  );
}

/** The sizes a widget is drawn at: the home screen's three and the lock screen's. */
export type SampleWidgetSize = 'small' | 'medium' | 'large' | 'lockScreen';

/** How far the Word shrinks to fit before it would wrap, the widget's `minimumScaleFactor`. */
const WIDGET_LEMMA_MIN_SCALE = 0.4;

interface SampleWidgetProps {
  size: SampleWidgetSize;
  mode: string;
  lemma: string;
  definition: string;
  /** Whether the medium and the large widget draw their sound, heart and share buttons. */
  buttons?: boolean;
  /** Whether the sticker carries the Pinned Word's pin; the small widget has no room for it. */
  pin?: boolean;
  testID?: string;
  /** Where the drawing places the widget, over its size. */
  style?: StyleProp<ViewStyle>;
}

/**
 * A widget of the drawing, in the look of the widget (XWidgets `c`, the
 * Settings board): the mode's name on a filled sticker, the Word over a red bar
 * and, on the medium and the large one, the short line, on the tile outlined
 * in ink over a hard red shadow. With `buttons`, the medium one stacks ▶,
 * the heart and share on its right and the large one sets them in a row at
 * its foot (`${testID}-buttons`); with `pin`, the sticker of the medium and
 * the large one carries a pin (`${testID}-pin`), as the Pinned Word's «МОЄ СЛОВО».
 */
export function SampleWidget(props: SampleWidgetProps) {
  // The widget keeps the Edition's own look in every Word Font and Colour Set, so its picture does too.
  return (
    <WidgetLook>
      <SampleWidgetFace {...props} />
    </WidgetLook>
  );
}

function SampleWidgetFace({
  size,
  mode,
  lemma,
  definition,
  buttons = false,
  pin = false,
  testID,
  style,
}: SampleWidgetProps) {
  const tokens = useTokens();
  const { colors, colorScheme } = tokens;
  const wide = size === 'medium' || size === 'large';
  // The lock screen's widget is one colour, the system's (XLockWidgets): no sticker, outline, shadow or bar.
  const lock = size === 'lockScreen';
  const drawnPin = pin && wide;
  const lemmaRole = wide ? 'widgetLemma' : 'widgetSmallLemma';
  const drawnButtons = buttons && wide && (
    <SampleButtons
      testID={testID === undefined ? undefined : `${testID}-buttons`}
      column={size === 'medium'}
    />
  );
  return (
    <View
      testID={testID}
      style={[
        styles.widget,
        sizeStyles[size],
        lock
          ? { backgroundColor: colors.tileEdge, borderWidth: 0 }
          : {
              backgroundColor: colors.tile,
              // The board's ink outline: the ink on light, the tile's dark edge on dark.
              borderColor: colorScheme === 'light' ? colors.ink : colors.tileEdge,
              boxShadow: [
                {
                  offsetX: widgetDrawing.shadow,
                  offsetY: widgetDrawing.shadow,
                  blurRadius: 0,
                  color: colors.accent,
                },
              ],
            },
        style,
        size === 'medium' && buttons && styles.besideButtons,
      ]}
    >
      <View style={styles.column}>
        <View
          style={
            lock
              ? undefined
              : [styles.sticker, drawnPin && styles.pinned, { backgroundColor: colors.accent }]
          }
        >
          {drawnPin && (
            <View testID={testID === undefined ? undefined : `${testID}-pin`}>
              <Icon name="pin" color={colors.onAccent} size={widgetDrawing.pin} />
            </View>
          )}
          {/* Two lines, shrunk to 0.7 at most, as the widget itself draws it (app pass 07.12, B-23). */}
          <Text
            {...roleTextSize('widgetMode')}
            numberOfLines={2}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
            style={[
              typeStyle('widgetMode', tokens),
              { color: lock ? colors.muted : colors.onAccent },
            ]}
          >
            {mode}
          </Text>
        </View>
        <View style={styles.widgetWord}>
          <Text
            {...roleTextSize(lemmaRole)}
            // As the widget draws it: a single Word shrinks on one line, words wrap between them, none is cut.
            numberOfLines={lemma.includes(' ') ? 3 : 1}
            adjustsFontSizeToFit
            minimumFontScale={WIDGET_LEMMA_MIN_SCALE}
            style={[typeStyle(lemmaRole, tokens), { color: colors.ink }]}
          >
            {lemma}
          </Text>
          {!lock && <View style={[styles.bar, { backgroundColor: colors.accent }]} />}
          {wide && (
            <Text
              {...roleTextSize('widgetLine')}
              numberOfLines={size === 'large' ? 4 : 2}
              style={[typeStyle('widgetLine', tokens), { color: colors.muted }]}
            >
              {definition}
            </Text>
          )}
        </View>
      </View>
      {drawnButtons}
    </View>
  );
}

/** The sound, heart and share buttons the widget draws, in this order. */
const SAMPLE_BUTTONS = ['play', 'heart', 'share'] as const;

/** The widget's buttons, outlined squares in a row, or in a column on the medium widget's right. */
function SampleButtons({ column, testID }: { column: boolean; testID?: string | undefined }) {
  const { colors } = useTokens();
  return (
    <View testID={testID} style={column ? styles.buttonColumn : styles.buttonRow}>
      {SAMPLE_BUTTONS.map((name) => (
        <View
          key={name}
          style={[
            styles.button,
            name === 'play'
              ? { backgroundColor: colors.accent, borderColor: colors.accent }
              : { borderColor: colors.ink },
          ]}
        >
          {name === 'heart' ? (
            <ActionIcon
              paths={HEART_ICON}
              look={{
                size: widgetDrawing.button.heart,
                color: colors.ink,
                innerColor: colors.ink,
                filled: false,
              }}
            />
          ) : (
            <Icon
              name={name}
              color={name === 'play' ? colors.onAccent : colors.ink}
              size={widgetDrawing.button.icon}
            />
          )}
        </View>
      ))}
    </View>
  );
}

/**
 * The widget guide's drawing: a home screen with the small and the medium
 * widget on it, over a caption that names the sizes. The widgets are drawn
 * in the other colour scheme than the screen, as the design has them. The
 * drawing is a picture: VoiceOver skips it, the steps carry the guide.
 */
function WidgetDrawing({
  caption,
  mode,
  lemma,
  definition,
  testID,
}: {
  /** The caption under the widgets, e.g. «Малий · Середній». */
  caption: string;
  mode: string;
  lemma: string;
  definition: string;
  testID?: string;
}) {
  const tokens = useTokens();
  const { radii } = tokens;
  return (
    <View
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.stage,
        { backgroundColor: widgetDrawing.wallpaper, borderRadius: radii.sheet },
      ]}
    >
      <InvertedTokens>
        <View style={styles.topRow}>
          <SampleWidget size="small" mode={mode} lemma={lemma} definition={definition} />
          <View style={styles.icons}>
            {Array.from({ length: widgetDrawing.iconRows }, (_, row) => (
              <View key={row} style={styles.iconRow}>
                <View style={styles.icon} />
                <View style={styles.icon} />
              </View>
            ))}
          </View>
        </View>
        <SampleWidget size="medium" mode={mode} lemma={lemma} definition={definition} />
      </InvertedTokens>
      <Text
        {...roleTextSize('widgetSub')}
        style={[
          typeStyle('widgetSub', tokens),
          styles.caption,
          { color: withAlpha(widgetDrawing.white, widgetDrawing.captionOpacity) },
        ]}
      >
        {caption}
      </Text>
    </View>
  );
}

/** How long a step of the widget guide takes to come in: 300 ms. */
const STEP_IN = {
  duration: 300,
  easing: Easing.out(Easing.quad),
  reduceMotion: ReduceMotion.Never,
};
/** How long after the step before it the next step starts to come in. */
const STEP_STAGGER_MS = 600;
/** How far below its place a step starts to rise from. */
const STEP_RISE = space[3];

/**
 * A step of the widget guide that rises and fades in at its turn, or stands
 * still from the start with Reduce Motion. It waits, unseen, until the system
 * says whether Reduce Motion is on, so the motion never starts for a reader who
 * turned it off.
 */
function AnimatedGuideStep({
  index,
  testID,
  ...step
}: Parameters<typeof GuideStep>[0] & { index: number }) {
  const reduceMotion = useReduceMotionKnown();
  /** 0 before the step comes in, 1 once it is in place. */
  const shown = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion === undefined) return;
    shown.value = reduceMotion ? 1 : withDelay(index * STEP_STAGGER_MS, withTiming(1, STEP_IN));
    // The shared value is stable, so only the answer about Reduce Motion starts the motion.
  }, [reduceMotion, index, shown]);
  const style = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateY: (1 - shown.value) * STEP_RISE }],
  }));
  return (
    <Animated.View testID={testID} style={style}>
      <GuideStep {...step} />
    </Animated.View>
  );
}

/**
 * The steps of the widget guide, in the order the reader does them, each
 * coming in at its turn (still with Reduce Motion). The `testID` names the
 * steps (`${testID}-step-1` on).
 */
export function WidgetGuideSteps({
  steps,
  testID,
}: {
  steps: readonly { readonly title: string; readonly hint?: string | undefined }[];
  testID: string;
}) {
  return (
    <View style={styles.steps}>
      {steps.map((step, index) => (
        <AnimatedGuideStep
          key={index}
          index={index}
          testID={`${testID}-step-${String(index + 1)}`}
          number={index + 1}
          title={step.title}
          hint={step.hint}
          last={index === steps.length - 1}
        />
      ))}
    </View>
  );
}

/**
 * The widget guide: the drawing of the widgets over the steps, in the order
 * the reader does them, each coming in at its turn (still with Reduce Motion).
 * Settings › «Віджети» shows it. The `testID` names the drawing (`${testID}-drawing`) and the steps
 * (`${testID}-step-1` on).
 */
export function WidgetGuide({
  steps,
  caption,
  mode,
  lemma,
  definition,
  testID,
}: {
  steps: readonly { readonly title: string; readonly hint: string }[];
  /** The caption under the widgets, e.g. «Малий · Середній». */
  caption: string;
  mode: string;
  lemma: string;
  definition: string;
  testID: string;
}) {
  return (
    <View>
      <WidgetDrawing
        testID={`${testID}-drawing`}
        caption={caption}
        mode={mode}
        lemma={lemma}
        definition={definition}
      />
      <WidgetGuideSteps steps={steps} testID={testID} />
    </View>
  );
}

const styles = StyleSheet.create({
  steps: { marginTop: space[4] },
  step: { flexDirection: 'row', gap: space[4], paddingVertical: space[4] },
  badge: {
    width: guideStep.badge,
    height: guideStep.badge,
    borderRadius: guideStep.badgeRadius,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { flex: 1, gap: space[1] },
  stage: { padding: space[4], gap: space[3] },
  topRow: { flexDirection: 'row', gap: space[3] },
  icons: { flex: 1, justifyContent: 'space-between' },
  iconRow: { flexDirection: 'row', gap: space[3] },
  icon: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: widgetDrawing.iconRadius,
    backgroundColor: withAlpha(widgetDrawing.white, widgetDrawing.iconOpacity),
  },
  widget: {
    justifyContent: 'space-between',
    gap: widgetDrawing.widgetGap,
    padding: widgetDrawing.widgetPadding,
    borderWidth: widgetDrawing.border,
    borderRadius: widgetDrawing.widgetRadius,
  },
  sticker: {
    alignSelf: 'flex-start',
    marginLeft: widgetDrawing.sticker.inset,
    paddingVertical: widgetDrawing.sticker.paddingVertical,
    paddingHorizontal: widgetDrawing.sticker.paddingHorizontal,
    transform: [{ skewX: widgetDrawing.sticker.skew }],
  },
  widgetWord: { gap: widgetDrawing.widgetGap },
  column: { flex: 1, justifyContent: 'space-between', gap: widgetDrawing.widgetGap },
  besideButtons: { flexDirection: 'row' },
  pinned: { flexDirection: 'row', alignItems: 'center', gap: space[1] },
  buttonRow: { flexDirection: 'row', gap: widgetDrawing.button.gap },
  buttonColumn: { justifyContent: 'center', gap: widgetDrawing.button.gap },
  button: {
    width: widgetDrawing.button.size,
    height: widgetDrawing.button.size,
    borderRadius: widgetDrawing.button.radius,
    borderWidth: widgetDrawing.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bar: {
    marginLeft: widgetDrawing.bar.inset,
    width: widgetDrawing.bar.width,
    height: widgetDrawing.bar.height,
    transform: [{ skewX: widgetDrawing.bar.skew }],
  },
  caption: { textAlign: 'center' },
});

const sizeStyles = StyleSheet.create({
  small: { flex: 1, aspectRatio: 1 },
  medium: { aspectRatio: widgetDrawing.mediumAspectRatio },
  large: { aspectRatio: 1 },
  lockScreen: {
    aspectRatio: widgetDrawing.lockScreenAspectRatio,
    padding: space[2],
    borderRadius: widgetDrawing.lockScreenRadius,
  },
});
