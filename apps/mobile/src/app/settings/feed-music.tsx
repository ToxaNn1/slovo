import { NO_FEED_MUSIC } from '@slovo/core';
import { OptionScreen, useTokens } from '@slovo/ui';
import { useIsFocused, useRouter } from 'expo-router';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { editionStrings } from '@/edition/edition';
import { useEditionInEffect } from '@/edition/remote-switches';
import { unmuteFeedMusic, useMusicWhile } from '@/feed-music/feed-music';
import { useInForeground } from '@/foreground/in-foreground';
import { chosenFeedMusic, feedMusicOptions } from '@/settings/feed-music';
import { useSettings } from '@/settings/settings';

const strings = editionStrings.settings.feedMusic;

/**
 * Settings › «Музика Стрічки»: «Без музики» and the pieces of the Edition.
 * The chosen one plays while the screen is open, unless the
 * reader silenced it from a Feed; a tap lets it be heard at once.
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
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1 } });
