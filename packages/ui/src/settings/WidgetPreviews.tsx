import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { SegmentedControl } from '../primitives/SegmentedControl';
import { useTokens } from '../providers/TokensProvider';
import { space, widgetDrawing } from '../tokens';
import { SampleWidget, type SampleWidgetSize } from './WidgetGuide';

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
 * screen. The drawing is a picture, so VoiceOver skips it. The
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
            mode={mode}
            lemma={lemma}
            definition={definition}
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
  fill: { flex: 1 },
});
