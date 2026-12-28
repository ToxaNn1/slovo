import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { SegmentedControl } from '../primitives/SegmentedControl';
import { useEdition } from '../providers/EditionProvider';
import { BrandFonts, useTokens } from '../providers/TokensProvider';
import { roleTextSize, space, typeStyle, widgetDrawing } from '../tokens';
import { SampleWidget, type SampleWidgetSize } from './WidgetGuide';

/** The Pinned Word the home-screen previews draw in place of the mode's Word, under its sticker. */
export interface WidgetPreviewPinned {
  readonly sticker: string;
  readonly lemma: string;
  readonly definition: string;
}

/** The Widget Quiz the previews draw under the switcher: its title, sticker, question and four options. */
export interface WidgetPreviewQuiz {
  readonly title: string;
  readonly sticker: string;
  readonly definition: string;
  readonly options: readonly [string, string, string, string];
}

/** How wide each preview is drawn, the board's 120, 250, 250 and 160 points. */
const WIDTHS: Record<SampleWidgetSize, number> = {
  small: 120,
  medium: 250,
  large: 250,
  lockScreen: 160,
};

/** The preview the screen opens on, as the board has it. */
const FIRST: SampleWidgetSize = 'medium';

/**
 * The widget previews of the Widgets screen: the widget drawn at the size the
 * reader picks, «Малий», «Середній», «Великий» and, while the lock-screen
 * widget is on, «Екран блокування». It is drawn in the screen's own colour
 * scheme, on the tile of the widget, as the Settings board has it. A preview is only a look: the pick is kept by nothing
 * and marked with no ✓, since the reader picks a widget's size on the home
 * screen. With `buttons` the medium and the large widget draw their sound,
 * heart and share buttons; with `pinned` the home-screen widgets draw the
 * Pinned Word under its sticker, the lock screen's keeps the mode; with
 * `quiz` the Widget Quiz is drawn under the switcher (`${testID}-quiz`).
 * The drawing is a picture, so VoiceOver skips it. The
 * `testID` names each segment (`${testID}-small`) and the widget drawn
 * (`${testID}-widget-small`).
 */
export function WidgetPreviews({
  accessibilityLabel,
  names,
  lockScreen,
  mode,
  lemma,
  definition,
  buttons = false,
  pinned,
  quiz,
  onPick,
  testID,
}: {
  /** What VoiceOver calls the switcher before the preview's name, e.g. «Віджети». */
  accessibilityLabel: string;
  names: Readonly<Record<SampleWidgetSize, string>>;
  /** Whether the lock-screen preview is offered. */
  lockScreen: boolean;
  mode: string;
  lemma: string;
  definition: string;
  buttons?: boolean;
  pinned?: WidgetPreviewPinned | undefined;
  quiz?: WidgetPreviewQuiz | undefined;
  /** Told each preview the reader picks, so the screen can show the steps that go with it. */
  onPick?: (size: SampleWidgetSize) => void;
  testID: string;
}) {
  const { colors, radii } = useTokens();
  const [shown, setShown] = useState<SampleWidgetSize>(FIRST);
  const sizes: readonly SampleWidgetSize[] = lockScreen
    ? ['small', 'medium', 'large', 'lockScreen']
    : ['small', 'medium', 'large'];
  // The lock-screen preview goes with its switch, so a pick of it falls back to the first.
  const size = sizes.includes(shown) ? shown : FIRST;
  // The lock screen's widget never shows the Pinned Word.
  const word =
    pinned === undefined || size === 'lockScreen'
      ? { mode, lemma, definition, pin: false }
      : { mode: pinned.sticker, lemma: pinned.lemma, definition: pinned.definition, pin: true };
  return (
    <View style={styles.previews}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.stage, { backgroundColor: colors.surfaceSunken, borderRadius: radii.sheet }]}
      >
        <View style={[styles.place, { width: WIDTHS[size] }]}>
          <SampleWidget
            testID={`${testID}-widget-${size}`}
            size={size}
            {...word}
            buttons={buttons}
            style={styles.fill}
          />
        </View>
      </View>
      <SegmentedControl
        accessibilityLabel={accessibilityLabel}
        segments={sizes.map((value) => ({
          value,
          label: names[value],
          testID: `${testID}-${value}`,
        }))}
        selected={size}
        onSelect={(picked) => {
          setShown(picked);
          onPick?.(picked);
        }}
      />
      {quiz !== undefined && <QuizPreview quiz={quiz} testID={`${testID}-quiz`} />}
    </View>
  );
}

/**
 * The Widget Quiz drawn as the large one looks: its sticker, the question's
 * definition and the four options, two by two, outlined in ink before a tap,
 * on the widget's tile, under a heading that names it.
 */
function QuizPreview({ quiz, testID }: { quiz: WidgetPreviewQuiz; testID: string }) {
  const tokens = useTokens();
  const { colors, radii } = tokens;
  const { voice } = useEdition();
  return (
    <View style={styles.previews}>
      <Text
        {...roleTextSize('sub')}
        {...voice}
        accessibilityRole="header"
        style={[typeStyle('sub', tokens), { color: colors.muted }]}
      >
        {quiz.title}
      </Text>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.stage, { backgroundColor: colors.surfaceSunken, borderRadius: radii.sheet }]}
      >
        <BrandFonts>
          <QuizWidget quiz={quiz} testID={testID} />
        </BrandFonts>
      </View>
    </View>
  );
}

/** The quiz widget itself, in the Edition's own families, which the widget keeps in every Word Font. */
function QuizWidget({ quiz, testID }: { quiz: WidgetPreviewQuiz; testID: string }) {
  const tokens = useTokens();
  const { colors, colorScheme } = tokens;
  const [first, second, third, fourth] = quiz.options;
  return (
    <View
      testID={testID}
      style={[
        styles.quiz,
        {
          backgroundColor: colors.tile,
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
      ]}
    >
      <View style={[styles.sticker, { backgroundColor: colors.accent }]}>
        <Text
          {...roleTextSize('widgetMode')}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
          style={[typeStyle('widgetMode', tokens), { color: colors.onAccent }]}
        >
          {quiz.sticker}
        </Text>
      </View>
      <Text
        {...roleTextSize('widgetLine')}
        numberOfLines={3}
        style={[typeStyle('widgetLine', tokens), { color: colors.ink }]}
      >
        {quiz.definition}
      </Text>
      <View style={styles.options}>
        {[
          [first, second],
          [third, fourth],
        ].map((row) => (
          <View key={row.join('|')} style={styles.optionRow}>
            {row.map((option) => (
              <View key={option} style={[styles.option, { borderColor: colors.ink }]}>
                <Text
                  {...roleTextSize('widgetLine')}
                  numberOfLines={2}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                  style={[
                    typeStyle('widgetLine', tokens),
                    styles.optionText,
                    { color: colors.ink },
                  ]}
                >
                  {option}
                </Text>
              </View>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  previews: { gap: space[3] },
  // As tall as the tallest preview, «Великий» (square at its width, with its shadow), so the
  // switcher under it stays put whichever is picked (app pass 07.12, B-22).
  stage: {
    padding: space[4],
    minHeight: WIDTHS.large + widgetDrawing.shadow + space[4] * 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  place: { flexDirection: 'row' },
  quiz: {
    width: WIDTHS.large,
    aspectRatio: 1,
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
  options: { flex: 1, gap: widgetDrawing.quizOption.gap },
  optionRow: { flex: 1, flexDirection: 'row', gap: widgetDrawing.quizOption.gap },
  option: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: widgetDrawing.quizOption.padding,
    borderWidth: widgetDrawing.border,
    borderRadius: widgetDrawing.quizOption.radius,
  },
  optionText: { textAlign: 'center' },
  fill: { flex: 1 },
});
