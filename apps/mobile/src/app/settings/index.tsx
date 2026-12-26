import {
  BackHeader,
  SettingsGroup,
  SettingsRow,
  space,
  UndoToastProvider,
  useTokens,
} from '@slovo/ui';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { editionStrings } from '@/edition/edition';
import { useEditionInEffect } from '@/edition/remote-switches';
import { useNotificationsSummary } from '@/notifications/notifications';
import { dayText } from '@/progress/day-text';
import { useResetProgress, useXpLogState } from '@/progress/xp-log';
import {
  AccountGroup,
  ProgressResetCard,
  ProgressResetDialog,
} from '@/settings/settings-list-account';
import { LookGroup, SoundGroup } from '@/settings/settings-list-groups';
import { LearningGroup } from '@/settings/settings-list-learning';
import {
  useAccountRows,
  useLearningRows,
  useProgressResetAsk,
  useSettingsBack,
} from '@/settings/settings-list-state';
import { useSettings } from '@/settings/settings';
import { useOpenScreen } from '@/use-open-screen';

const strings = editionStrings.settings;

/**
 * Settings, as screen 83 of board 11: every row with its icon and its line,
 * a row that opens a screen with its value beside the chevron, the groups in
 * the board's order. Each row is shown while its feature is on in effect: the
 * Account, «Менше руху», «Звуки», «Голос диктора», the Daily Goal, the Rarity
 * Range (ADR 0156), «Пройти тест ще раз», «Відзнаки», «Анкета: підлаштувати
 * Стрічку», «Перерва», the counters, «Самоперевірка» and «Конфіденційність»,
 * which holds the privacy switch and the Data export (ADR 0135; the privacy
 * policy link lives in «Про SLOVO»). Seasonal Decor has no row.
 * Under the groups, «Скинути прогрес» asks in its sheet and starts the
 * progress over.
 */
export default function SettingsScreen() {
  // The toast after the Progress reset shows on this screen.
  return (
    <UndoToastProvider>
      <SettingsList />
    </UndoToastProvider>
  );
}

function SettingsList() {
  const { current, update } = useSettings();
  const { colors } = useTokens();
  const openScreen = useOpenScreen();
  const edition = useEditionInEffect();
  const base = { current, update, edition, openScreen };
  const back = useSettingsBack(edition);
  const notificationsSummary = useNotificationsSummary();
  const { dailyGoal, weeklyGoal } = useXpLogState();
  const learningRows = useLearningRows();
  const { breakLastDay } = learningRows;
  const accountRows = useAccountRows();
  const reset = useProgressResetAsk(useResetProgress());
  return (
    <SafeAreaView
      testID="settings"
      edges={['top']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <View style={styles.bar}>
        <BackHeader titleRole="settingsTitle" title={strings.title} back={back} />
      </View>
      <ScrollView
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        testID="settings-scroll"
        contentContainerStyle={styles.content}
      >
        <LookGroup {...base} />
        <SoundGroup {...base} notificationsSummary={notificationsSummary} />
        <LearningGroup
          {...base}
          rows={learningRows}
          progress={{
            dailyGoal,
            weeklyGoal,
            breakUntil: breakLastDay === undefined ? undefined : dayText(breakLastDay),
          }}
        />
        <AccountGroup rows={accountRows} openScreen={openScreen} />
        {/* Development builds alone: a production bundle drops the branch (owner, 20.11). */}
        {__DEV__ && (
          <View style={styles.section}>
            <SettingsGroup>
              <SettingsRow
                testID="settings-row-test-profile"
                icon="testProfile"
                label="Тестовий профіль"
                subtitle="Чистий · Тиждень · Пів року"
                end={{
                  kind: 'chevron',
                  onPress: () => {
                    openScreen('/settings/test-profile');
                  },
                }}
              />
            </SettingsGroup>
          </View>
        )}
        {edition.isFeatureEnabled('progressReset') && <ProgressResetCard reset={reset} />}
      </ScrollView>
      <ProgressResetDialog reset={reset} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  // The back header stays above the list, so the list scrolls under it, not the header under the status bar.
  bar: { paddingHorizontal: space[5], paddingTop: space[2] },
  content: { paddingHorizontal: space[5], paddingBottom: space[8] },
  section: { marginTop: space[4] },
});
