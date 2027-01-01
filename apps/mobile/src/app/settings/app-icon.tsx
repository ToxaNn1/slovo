import { AppIconPicker, BackHeader, space, typeStyle, useEdition, useTokens } from '@slovo/ui';
import { Redirect, useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { editionStrings } from '@/edition/edition';
import { useAppIcon } from '@/settings/app-icon';

const strings = editionStrings.settings.appIcons;

/**
 * Settings › «Іконка застосунку» (mock-up 7.2): the nine icons in three
 * columns, the one on the home screen ringed, and the line that iOS will
 * tell of the change itself. A tap puts the icon there at once; the choice
 * belongs to this iPhone. Where there are no icons to choose (Android), a link
 * here lands on Settings.
 */
export default function AppIconScreen() {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const router = useRouter();
  const appIcon = useAppIcon();
  if (appIcon === undefined) return <Redirect href="/settings" />;
  return (
    <SafeAreaView
      testID="app-icon-screen"
      edges={['top']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <View style={styles.bar}>
        <BackHeader
          titleRole="settingsSubTitle"
          title={strings.title}
          back={{
            label: editionStrings.settings.title,
            testID: 'app-icon-back',
            onPress: () => {
              router.back();
            },
          }}
        />
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <AppIconPicker
          testID="app-icons"
          icons={appIcon.options}
          chosen={appIcon.chosen ?? ''}
          onChoose={appIcon.choose}
        />
        <Text {...voice} style={[styles.note, typeStyle('sub', tokens), { color: colors.muted }]}>
          {strings.note}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  bar: { paddingHorizontal: space[5], paddingTop: space[2], paddingBottom: space[2] },
  content: { paddingHorizontal: space[5], paddingTop: space[2], paddingBottom: space[8] },
  note: { textAlign: 'center', paddingTop: space[5] },
});
