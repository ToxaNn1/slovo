import type { WidgetSnapshot } from '@slovo/contracts';
import type { Composition } from '@slovo/core';
import {
  BackHeader,
  space,
  typeStyle,
  useEdition,
  useTokens,
  WidgetGuideSteps,
  WidgetPreviews,
} from '@slovo/ui';
import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useCompositionRead } from '@/composition';
import { nativeModules } from '@/device/device-native-modules';
import { devicePlatform } from '@/device/device-platform';
import { editionStrings } from '@/edition/edition';
import { useEditionInEffect } from '@/edition/remote-switches';

const { allEntries, guide, pinned: pinnedSticker, quizSticker } = editionStrings.widget;
const strings = editionStrings.settings.widgets;

/** Reads the Widget Snapshot the widget would show now. */
const readSnapshot = ({ widget }: Composition) => widget.snapshot(editionStrings.notificationBody);

/**
 * The Word the previews draw: the first of «Усі слова» in the Widget
 * Snapshot, or the guide's sample while the snapshot reads or has none.
 */
function previewWordOf(snapshot: WidgetSnapshot | undefined) {
  const first = snapshot?.entries.find(({ id }) => id === snapshot.allEntries[0]);
  return first === undefined
    ? guide.sample
    : { lemma: first.headline, definition: first.secondLine };
}

/** The Pinned Word the home-screen previews draw, while the Widget Snapshot has one. */
function pinnedOf(snapshot: WidgetSnapshot | undefined) {
  const pin = snapshot?.pinned;
  const entry = pin && snapshot.entries.find(({ id }) => id === pin.entryId);
  return entry && { sticker: pinnedSticker, lemma: entry.headline, definition: entry.secondLine };
}

/** The Widget Quiz's preview: the first question of the Widget Snapshot, while it has one. */
function quizOf(snapshot: WidgetSnapshot | undefined) {
  const question = snapshot?.quiz?.[0];
  return (
    question && {
      title: strings.quiz,
      sticker: quizSticker,
      definition: question.definition,
      options: question.options,
      hint: strings.quizHint,
    }
  );
}

/** Android's widget: three sizes on the home screen, with no buttons and nothing to choose on it. */
const onAndroid = devicePlatform === 'android';

/**
 * Settings › «Віджети»: what each widget looks like, drawn from the Widget
 * Snapshot, over the three steps to add one. The previews are
 * only a look and keep nothing; the lock-screen one is there
 * while the snapshot carries the lock-screen widget, and the steps under it
 * are the lock screen's while it is picked (QA 10.12). With the widget
 * previews off, the home-screen steps alone. The previews draw the widget's
 * buttons, the Pinned Word and the Widget Quiz while the snapshot carries
 * them. Under each preview a line says what the widget itself chooses: the
 * Word's, with Category mode, its Category, frequency and «Тло», or on the lock
 * screen the first two; the quiz's, its «Тло» alone. On Android, whose
 * widget has none of these, the three sizes of the Word over steps of its own.
 */
export default function WidgetsScreen() {
  // No widget on a binary without its modules: a link here lands on Settings.
  if (!nativeModules.has(onAndroid ? 'androidWidget' : 'widget'))
    return <Redirect href="/settings" />;
  return <WidgetGuide />;
}

function WidgetGuide() {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const router = useRouter();
  const inEffect = useEditionInEffect();
  const previewsOn = inEffect.isFeatureEnabled('widgetPreviews');
  const read = useCompositionRead(readSnapshot, 'widget previews');
  const snapshot = read.status === 'ready' ? read.value : undefined;
  const [lockScreenPicked, setLockScreenPicked] = useState(false);
  const lockScreen = !onAndroid && snapshot?.lockScreenWidget === true;
  // The lock-screen preview goes with its widget, and its steps with it.
  const homeSteps = onAndroid ? guide.androidSteps : guide.steps;
  const steps = previewsOn && lockScreen && lockScreenPicked ? guide.lockScreenSteps : homeSteps;
  const wordHint =
    !onAndroid && inEffect.isFeatureEnabled('widgetCategoryMode')
      ? lockScreen && lockScreenPicked
        ? strings.lockScreenHint
        : strings.editHint
      : undefined;
  return (
    <SafeAreaView
      testID="widget-guide"
      edges={['top']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      {/* The title beside the back tile, as on every screen a Settings row opens (owner 08.11). */}
      <View style={styles.bar}>
        <BackHeader
          titleRole="settingsSubTitle"
          title={strings.title}
          back={{
            label: editionStrings.settings.title,
            testID: 'widget-guide-back',
            onPress: () => {
              router.back();
            },
          }}
        />
      </View>
      <ScrollView
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        testID="widgets-scroll"
        contentContainerStyle={styles.content}
      >
        <View style={styles.header}>
          <Text {...voice} style={[typeStyle('sub', tokens), { color: colors.muted }]}>
            {onAndroid ? strings.androidSubtitle : strings.subtitle}
          </Text>
        </View>
        {previewsOn && (
          <WidgetPreviews
            testID="widget-previews"
            title={strings.word}
            hint={wordHint}
            accessibilityLabel={strings.title}
            names={strings.previews}
            lockScreen={lockScreen}
            mode={allEntries}
            onPick={(size) => {
              setLockScreenPicked(size === 'lockScreen');
            }}
            {...previewWordOf(snapshot)}
            buttons={!onAndroid && snapshot?.buttons === true}
            pinned={onAndroid ? undefined : pinnedOf(snapshot)}
            quiz={onAndroid ? undefined : quizOf(snapshot)}
          />
        )}
        <WidgetGuideSteps testID="widget-guide" steps={steps} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  // The back header stays above the list, so the list scrolls under it, not the header under the status bar.
  bar: { paddingHorizontal: space[5], paddingTop: space[2], paddingBottom: space[2] },
  content: { paddingHorizontal: space[5], paddingBottom: space[8] },
  header: { paddingBottom: space[4] },
});
