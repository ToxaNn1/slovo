import {
  BackHeader,
  Button,
  space,
  typeStyle,
  useEdition,
  useTokens,
  WidgetGuideSteps,
} from '@slovo/ui';
import { useRouter } from 'expo-router';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { editionStrings } from '@/edition/edition';

const strings = editionStrings.settings.wallpaper;

/** The steps as the guide draws them: what to do, with no hint under it. */
const steps = strings.steps.map((title) => ({ title }));

/** Opens the Shortcuts app, where the reader adds the morning automation. */
const SHORTCUTS_LINK = 'shortcuts://';

/**
 * Settings › «Шпалери» (mock-up 7.3, variant Б): why SLOVO needs a Shortcuts
 * automation to change the lock-screen wallpaper each morning, its four
 * steps, and the button that opens Shortcuts. The automation runs the daily
 * wallpaper intent, which hands over today's picture from the App Group.
 */
export default function WallpaperScreen() {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const router = useRouter();
  return (
    <SafeAreaView
      testID="wallpaper-screen"
      edges={['top']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <View style={styles.bar}>
        <BackHeader
          titleRole="settingsSubTitle"
          title={strings.title}
          back={{
            label: editionStrings.settings.title,
            testID: 'wallpaper-back',
            onPress: () => {
              router.back();
            },
          }}
        />
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <Text {...voice} style={[typeStyle('sub', tokens), { color: colors.muted }]}>
          {strings.intro}
        </Text>
        <WidgetGuideSteps testID="wallpaper-guide" steps={steps} />
        <Button
          testID="wallpaper-open-shortcuts"
          label={strings.openShortcuts}
          onPress={() => {
            void Linking.openURL(SHORTCUTS_LINK);
          }}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  bar: { paddingHorizontal: space[5], paddingTop: space[2], paddingBottom: space[2] },
  content: {
    gap: space[5],
    paddingHorizontal: space[5],
    paddingTop: space[2],
    paddingBottom: space[8],
  },
});
