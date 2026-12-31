import { NO_FEED_BACKGROUND } from '@slovo/core';
import { BackHeader, FeedBackgroundPicker, fill, space, useTokens } from '@slovo/ui';
import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { editionStrings } from '@/edition/edition';
import { useEditionInEffect } from '@/edition/remote-switches';
import { chosenFeedBackground, feedBackgroundOptions } from '@/settings/feed-background';
import { useSettings } from '@/settings/settings';

const strings = editionStrings.settings.feedBackground;

/** Settings › «Фон Стрічки»: «Без фону» and the photos of the Edition; a tap puts one behind the Feed at once. */
export default function FeedBackgroundScreen() {
  const { colors } = useTokens();
  const router = useRouter();
  const { current, update } = useSettings();
  const photos = feedBackgroundOptions(useEditionInEffect());
  return (
    <SafeAreaView
      testID="feed-background-screen"
      edges={['top']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <View style={styles.bar}>
        <BackHeader
          titleRole="settingsSubTitle"
          title={strings.row}
          back={{
            label: editionStrings.settings.title,
            testID: 'feed-background-back',
            onPress: () => {
              router.back();
            },
          }}
        />
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <FeedBackgroundPicker
          testID="feed-backgrounds"
          options={[
            { id: NO_FEED_BACKGROUND, name: strings.none },
            ...photos.map(({ id, name, author, preview }) => ({
              id,
              name,
              preview,
              credit: fill(strings.credit, { author }),
            })),
          ]}
          chosen={chosenFeedBackground(photos, current.feedBackground)?.id ?? NO_FEED_BACKGROUND}
          onChoose={(feedBackground) => {
            // «Без фону» is ringed for a photo this app does not have too, and a tap on it clears that one.
            if (feedBackground !== current.feedBackground) update({ feedBackground });
          }}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  bar: { paddingHorizontal: space[5], paddingTop: space[2], paddingBottom: space[2] },
  content: { paddingHorizontal: space[5], paddingTop: space[2], paddingBottom: space[8] },
});
