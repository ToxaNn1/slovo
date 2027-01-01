import type { Theme } from '@slovo/contracts';
import { ChoiceRow, SettingsGroup, SettingsRow, space, useHaptics } from '@slovo/ui';
import type { ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { nativeModules } from '@/device/device-native-modules';
import { devicePlatform } from '@/device/device-platform';
import { editionStrings } from '@/edition/edition';
import { useAppIcon } from '@/settings/app-icon';
import { colorsOnOffer, colorsRowValue } from '@/settings/colors';
import { feedBackgroundRowValue } from '@/settings/feed-background';
import { feedMusicRowValue } from '@/settings/feed-music';
import type { SettingsListBase } from '@/settings/settings-list-state';

const strings = editionStrings.settings;
const subtitles = strings.rowSubtitles;
/** Android's widget has a module of its own and is on the home screen alone. */
const onAndroid = devicePlatform === 'android';

/** The Themes in the board's order, Світла · Темна · Системна; the stored values and the default stay as they are. */
const THEME_ORDER = ['light', 'dark', 'system'] as const satisfies readonly Theme[];

const themeSegments = THEME_ORDER.map((theme) => ({
  value: theme,
  label: strings.themes[theme],
  testID: `settings-theme-${theme}`,
}));

/** One block of the Settings list, spaced from the one above it. */
export function SettingsSection({ testID, children }: { testID?: string; children: ReactNode }) {
  return (
    <View testID={testID} style={styles.section}>
      {children}
    </View>
  );
}

/** «Вигляд»: the Theme, «Кольори», «Фон Стрічки», «Музика Стрічки», «Менше руху», the app icon and the daily wallpaper on an iPhone, and the text size. */
export function LookGroup({ current, update, edition, openScreen }: SettingsListBase) {
  const background = feedBackgroundRowValue(edition, current.feedBackground);
  const music = feedMusicRowValue(edition, current.feedMusic);
  const haptics = useHaptics();
  const appIcon = useAppIcon();
  return (
    <SettingsSection testID="settings-group-look">
      <SettingsGroup title={strings.groups.look}>
        <ChoiceRow
          icon="theme"
          label={strings.theme}
          subtitle={subtitles.theme}
          segments={themeSegments}
          selected={current.theme}
          onSelect={(theme) => {
            // The tick of a picked segment, as a native segmented control gives.
            if (theme !== current.theme) haptics.selection();
            update({ theme });
          }}
        />
        {colorsOnOffer(edition) && (
          <SettingsRow
            testID="settings-row-colors"
            icon="colors"
            label={strings.colors.row}
            subtitle={strings.colors.rowSub}
            end={{
              kind: 'chevron',
              value: colorsRowValue(edition, current),
              onPress: () => {
                openScreen('/settings/colors');
              },
            }}
          />
        )}
        {background !== undefined && (
          <SettingsRow
            testID="settings-row-feed-background"
            icon="feedBackground"
            label={strings.feedBackground.row}
            subtitle={strings.feedBackground.rowSub}
            end={{
              kind: 'chevron',
              value: background,
              onPress: () => {
                openScreen('/settings/feed-background');
              },
            }}
          />
        )}
        {music !== undefined && (
          <SettingsRow
            testID="settings-row-feed-music"
            icon="feedMusic"
            label={strings.feedMusic.row}
            subtitle={strings.feedMusic.rowSub}
            end={{
              kind: 'chevron',
              value: music,
              onPress: () => {
                openScreen('/settings/feed-music');
              },
            }}
          />
        )}
        {edition.isFeatureEnabled('reduceMotion') && (
          <SettingsRow
            testID="settings-reduce-motion"
            icon="reduceMotion"
            label={strings.reduceMotion.title}
            subtitle={strings.reduceMotion.explanation}
            end={{
              kind: 'switch',
              value: current.reduceMotion,
              onChange: (reduceMotion) => {
                update({ reduceMotion });
              },
            }}
          />
        )}
        {appIcon !== undefined && (
          <SettingsRow
            testID="settings-row-app-icon"
            icon="appIcon"
            label={strings.rows.appIcon}
            subtitle={subtitles.appIcon}
            end={{
              kind: 'chevron',
              value: appIcon.chosenName,
              onPress: () => {
                openScreen('/settings/app-icon');
              },
            }}
          />
        )}
        {/* The daily wallpaper needs Shortcuts, which only iOS has. */}
        {Platform.OS === 'ios' && edition.isFeatureEnabled('dailyWallpaper') && (
          <SettingsRow
            testID="settings-row-wallpaper"
            icon="wallpaper"
            label={strings.rows.wallpaper}
            subtitle={subtitles.wallpaper}
            end={{
              kind: 'chevron',
              onPress: () => {
                openScreen('/settings/wallpaper');
              },
            }}
          />
        )}
        <SettingsRow
          testID="settings-row-text-size"
          icon="textSize"
          label={strings.rows.textSize}
          subtitle={subtitles.textSize}
          end={{
            kind: 'chevron',
            value: strings.textSize.sizes[current.textSize],
            onPress: () => {
              openScreen('/settings/text-size');
            },
          }}
        />
      </SettingsGroup>
    </SettingsSection>
  );
}

/**
 * «Звук»: the sounds, the narrator's voice, the vibration, the notifications
 * and the widgets, where the binary has the widget.
 */
export function SoundGroup({
  current,
  update,
  edition,
  openScreen,
  notificationsSummary,
}: SettingsListBase & { notificationsSummary: string }) {
  return (
    <SettingsSection testID="settings-group-sound">
      <SettingsGroup title={strings.groups.sound}>
        {edition.isFeatureEnabled('sounds') && (
          <SettingsRow
            testID="settings-sounds"
            icon="sounds"
            label={strings.sounds.sounds}
            subtitle={subtitles.sounds}
            end={{
              kind: 'switch',
              value: current.sounds,
              onChange: (sounds) => {
                update({ sounds });
              },
            }}
          />
        )}
        {edition.isFeatureEnabled('narratorVoice') && (
          <SettingsRow
            testID="settings-row-narrator-voice"
            icon="narratorVoice"
            label={strings.narratorVoice.row}
            subtitle={strings.narratorVoice.rowSub}
            end={{
              kind: 'chevron',
              value: edition.narratorVoiceOf(current.narratorVoice).name,
              onPress: () => {
                openScreen('/settings/narrator-voice');
              },
            }}
          />
        )}
        <SettingsRow
          testID="settings-vibration"
          icon="vibration"
          label={strings.sounds.vibration}
          subtitle={subtitles.vibration}
          end={{
            kind: 'switch',
            value: current.vibration,
            onChange: (vibration) => {
              update({ vibration });
            },
          }}
        />
        <SettingsRow
          testID="settings-row-notifications"
          icon="notifications"
          label={strings.rows.notifications}
          subtitle={subtitles.notifications}
          end={{
            kind: 'chevron',
            value: notificationsSummary,
            onPress: () => {
              openScreen('/settings/notifications');
            },
          }}
        />
        {/* A binary without the widget's modules has no row to it. */}
        {nativeModules.has(onAndroid ? 'androidWidget' : 'widget') && (
          <SettingsRow
            testID="settings-row-widgets"
            icon="widgets"
            label={strings.rows.widgets}
            subtitle={onAndroid ? subtitles.androidWidgets : subtitles.widgets}
            end={{
              kind: 'chevron',
              onPress: () => {
                openScreen('/settings/widgets');
              },
            }}
          />
        )}
      </SettingsGroup>
    </SettingsSection>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: space[4] },
});
