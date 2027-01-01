import { NO_FEED_MUSIC } from '@slovo/core';
import {
  NavigationRow,
  OptionScreen,
  SettingsGroup,
  roleTextSize,
  typeStyle,
  useEdition,
  useTokens,
} from '@slovo/ui';
import { useIsFocused, useRouter } from 'expo-router';
import { StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { editionStrings, editionTokenFile } from '@/edition/edition';
import { useEditionInEffect } from '@/edition/remote-switches';
import { unmuteFeedMusic, useMusicWhile } from '@/feed-music/feed-music';
import { useInForeground } from '@/foreground/in-foreground';
import { chosenFeedMusic, feedMusicOptions } from '@/settings/feed-music';
import { openPageInApp } from '@/settings/legal-page';
import { useSettings } from '@/settings/settings';

const strings = editionStrings.settings.feedMusic;

/**
 * Settings › «Музика Стрічки»: «Без музики» and the pieces of the Edition.
 * The chosen one plays while the screen is open, unless the
 * reader silenced it from a Feed; a tap lets it be heard at once. Under the
 * list are the source and the licence of the music, which CC BY asks to show.
 */
export default function FeedMusicScreen() {
  const { colors } = useTokens();
  const router = useRouter();
  const { current, update } = useSettings();
  const pieces = feedMusicOptions(useEditionInEffect());
  const chosen = chosenFeedMusic(pieces, current.feedMusic);
  const focused = useIsFocused();
  const inForeground = useInForeground();
  useMusicWhile(chosen?.piece, focused && inForeground);
  return (
    <SafeAreaView
      testID="feed-music-screen"
      edges={['top']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <OptionScreen
        testID="feed-music"
        title={strings.row}
        subtitle={strings.lead}
        back={{
          label: editionStrings.settings.title,
          testID: 'feed-music-back',
          onPress: () => {
            router.back();
          },
        }}
        options={[
          { value: NO_FEED_MUSIC, label: strings.none, testID: 'feed-music-none' },
          ...pieces.map(({ id, name, credit }) => ({
            value: id,
            label: name,
            line: credit,
            testID: `feed-music-${id}`,
          })),
        ]}
        selected={chosen?.id ?? NO_FEED_MUSIC}
        onSelect={(feedMusic) => {
          unmuteFeedMusic();
          // «Без музики» is marked for a piece this app does not have too, and a tap on it clears that one.
          if (feedMusic !== current.feedMusic) update({ feedMusic });
        }}
        footer={pieces.length > 0 && <MusicLicence />}
      />
    </SafeAreaView>
  );
}

/** Where the music comes from, its licence and what was changed in it, with both pages a tap away. */
function MusicLicence() {
  const tokens = useTokens();
  const { voice } = useEdition();
  const music = editionTokenFile.feedMusic;
  if (music === undefined) return null;
  return (
    <>
      <Text
        {...roleTextSize('sub')}
        {...voice}
        testID="feed-music-licence-note"
        style={[typeStyle('sub', tokens), { color: tokens.colors.muted }]}
      >
        {strings.licenceNote}
      </Text>
      <SettingsGroup>
        <NavigationRow
          testID="feed-music-source"
          label={strings.source}
          onPress={() => {
            openPageInApp(music.source);
          }}
        />
        <NavigationRow
          testID="feed-music-licence"
          label={strings.licence}
          onPress={() => {
            openPageInApp(music.licence);
          }}
        />
      </SettingsGroup>
    </>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1 } });
