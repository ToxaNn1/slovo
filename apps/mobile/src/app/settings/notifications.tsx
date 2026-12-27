import {
  BackHeader,
  NavigationRow,
  SettingsGroup,
  SwitchRow,
  space,
  typeStyle,
  useEdition,
  useTokens,
} from '@slovo/ui';
import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { editionStrings } from '@/edition/edition';
import {
  openNotificationSettings,
  useExactTimeOffer,
  useNotificationsChanges,
  useNotificationsShownOn,
  useNotificationsState,
} from '@/notifications/notifications';
import { NotificationTimes } from '@/notifications/notification-times';

const strings = editionStrings.notifications;

/**
 * Settings › Сповіщення: the switch «Сповіщення» with the Word's and the
 * Reminder's times under it (ADR 0200), and the switch for the notification
 * sound, shown only while notifications are on. A change applies at once.
 * While the reader hasn't been asked for permission, as after «Пізніше» in the
 * onboarding, switching «Сповіщення» on asks, and a grant plans the
 * notifications (app pass 05.12: a separate «Увімкнути сповіщення» only
 * repeated the switch). While iOS denies
 * notifications, a line above the switch says so, with a row that opens the
 * app's iOS settings. The switch shows on only while iOS allows notifications.
 * On Android 12+, while it shows on and the reader hasn't allowed the exact
 * time, the row «Точний час» under the times opens the system page where they
 * allow it (#2888).
 */
export default function NotificationsScreen() {
  const state = useNotificationsState();
  const shownOn = useNotificationsShownOn();
  const { setSound } = useNotificationsChanges();
  const openExactTime = useExactTimeOffer();
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const router = useRouter();

  return (
    <SafeAreaView
      testID="notifications"
      edges={['top']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <View style={styles.bar}>
        <BackHeader
          titleRole="settingsSubTitle"
          title={strings.title}
          back={{
            label: editionStrings.settings.title,
            testID: 'notifications-back',
            onPress: () => {
              router.back();
            },
          }}
        />
      </View>
      <ScrollView
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        testID="notifications-scroll"
        contentContainerStyle={styles.content}
      >
        {state.permission === 'denied' && (
          <View testID="notifications-denied" style={styles.denied}>
            <Text {...voice} style={[typeStyle('hint', tokens), { color: colors.ink }]}>
              {strings.denied.message}
            </Text>
            <SettingsGroup>
              <NavigationRow
                testID="notifications-open-settings"
                label={strings.denied.openSettings}
                onPress={openNotificationSettings}
              />
            </SettingsGroup>
          </View>
        )}
        <NotificationTimes />
        {openExactTime !== undefined && (
          <View style={styles.section}>
            <SettingsGroup>
              <NavigationRow
                testID="notifications-exact-time"
                label={strings.exactTime.title}
                subtitle={strings.exactTime.message}
                onPress={openExactTime}
              />
            </SettingsGroup>
          </View>
        )}
        {shownOn && (
          <View style={styles.section}>
            <SettingsGroup>
              <SwitchRow
                testID="notifications-sound"
                label={strings.sound}
                value={state.sound}
                onChange={setSound}
              />
            </SettingsGroup>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  // The back header stays above the list, so the list scrolls under it, not the header under the status bar.
  bar: { paddingHorizontal: space[5], paddingTop: space[2], paddingBottom: space[2] },
  content: { paddingHorizontal: space[5], paddingBottom: space[8] },
  section: { marginTop: space[6] },
  denied: { gap: space[3], marginBottom: space[6] },
});
