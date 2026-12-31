import {
  BackHeader,
  DigitText,
  FeedbackSheet,
  NavigationRow,
  roleTextSize,
  rowPadding,
  SettingsGroup,
  space,
  typeStyle,
  UndoToastProvider,
  useEdition,
  useTokens,
  useUndoToast,
} from '@slovo/ui';
import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useSystemBarRoom } from '../system-bar-room';

import { logError } from '../diagnostics/log';
import { editionStrings } from '../edition/edition';
import { useSendFeedback } from '../feedback/feedback-send';
import { reviewAddress } from '../edition/store-link';
import { useSubscribed } from '../opening';
import { useShell } from '../shell-value';

const strings = editionStrings.settings;

/**
 * Settings › «Допомога» (ADR 0245): «Написати нам», which opens the form
 * «Побажання» while `feedback` is on; «Оцінити в App Store» on iOS, which
 * opens the app's review page; and the device's Support code, which a tap
 * copies, a toast saying so. The code names the device to the owner and
 * nothing more, so the screen shows it as it is.
 */
export function HelpScreen() {
  return (
    <UndoToastProvider>
      <HelpList />
    </UndoToastProvider>
  );
}

function HelpList() {
  const { colors } = useTokens();
  const router = useRouter();
  const send = useSendFeedback();
  const [writing, setWriting] = useState(false);
  const systemBar = useSystemBarRoom();
  return (
    <SafeAreaView
      testID="help"
      edges={['top']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <View style={styles.bar}>
        <BackHeader
          titleRole="settingsSubTitle"
          title={strings.rows.help}
          back={{
            label: strings.title,
            testID: 'help-back',
            onPress: () => {
              router.back();
            },
          }}
        />
      </View>
      <ScrollView
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        testID="help-scroll"
        contentContainerStyle={[styles.content, { paddingBottom: space[8] + systemBar }]}
      >
        {/* One condition per row: the group draws its hairlines between its children. */}
        {(send !== undefined || Platform.OS === 'ios') && (
          <SettingsGroup>
            {send !== undefined && (
              <NavigationRow
                testID="help-write"
                label={strings.help.write}
                onPress={() => {
                  setWriting(true);
                }}
              />
            )}
            {Platform.OS === 'ios' && (
              <NavigationRow
                testID="help-rate"
                label={strings.help.rate}
                onPress={() => {
                  Linking.openURL(reviewAddress()).catch((error: unknown) => {
                    logError('Could not open the review page', error);
                  });
                }}
              />
            )}
          </SettingsGroup>
        )}
        <View style={styles.section}>
          <SupportCodeRow />
        </View>
      </ScrollView>
      {send !== undefined && (
        <FeedbackSheet
          visible={writing}
          onSend={(draft) => {
            setWriting(false);
            send(draft);
          }}
          onClose={() => {
            setWriting(false);
          }}
        />
      )}
    </SafeAreaView>
  );
}

/**
 * The Support code in its own group: its name, the code large, and «Торкнись,
 * щоб скопіювати». A tap copies the code and a toast says so; while the code
 * reads, the row shows its name alone and is off.
 */
function SupportCodeRow() {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const showToast = useUndoToast();
  const { supportCode } = useShell();
  const state = useSubscribed(supportCode, (opening) => opening.state);
  const code = state.status === 'ready' ? state.value : undefined;
  const texts = strings.help;
  const copy = () => {
    if (code === undefined) return;
    void Clipboard.setStringAsync(code).then(
      () => {
        showToast({ message: texts.copied });
      },
      (error: unknown) => {
        logError('Could not copy the Support code', error);
      },
    );
  };
  return (
    <SettingsGroup>
      <Pressable
        testID="help-support-code"
        accessibilityRole="button"
        // VoiceOver spells the code a character at a time.
        accessibilityLabel={
          code === undefined
            ? texts.supportCode
            : `${texts.supportCode}, ${code.split('').join(' ')}`
        }
        accessibilityHint={code === undefined ? undefined : texts.supportCodeLine}
        accessibilityState={{ disabled: code === undefined }}
        disabled={code === undefined}
        {...voice}
        onPress={copy}
        style={({ pressed }) => [styles.code, pressed && { backgroundColor: colors.surfaceSunken }]}
      >
        <Text
          {...roleTextSize('rowLabel')}
          style={[typeStyle('rowLabel', tokens), { color: colors.ink }]}
        >
          {texts.supportCode}
        </Text>
        {code !== undefined && (
          <DigitText
            {...roleTextSize('heading')}
            style={[typeStyle('heading', tokens), { color: colors.ink }]}
          >
            {code}
          </DigitText>
        )}
        {code !== undefined && (
          <Text
            {...roleTextSize('rowSub')}
            style={[typeStyle('rowSub', tokens), { color: colors.muted }]}
          >
            {texts.supportCodeLine}
          </Text>
        )}
      </Pressable>
    </SettingsGroup>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  bar: { paddingHorizontal: space[5], paddingTop: space[2] },
  content: { paddingHorizontal: space[5] },
  section: { marginTop: space[6] },
  code: { padding: rowPadding, gap: space[1] },
});
