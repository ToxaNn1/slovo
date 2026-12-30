import type { Composition } from '@slovo/core';
import { BackHeader, ColorSetPicker, space, useTokens } from '@slovo/ui';
import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useCompositionRead } from '@/composition';
import { edition as shippedEdition, editionStrings } from '@/edition/edition';
import { useEditionInEffect } from '@/edition/remote-switches';
import { chosenOf, colorSetOptions, wordFontOptions } from '@/settings/colors';
import { useSettings } from '@/settings/settings';

const strings = editionStrings.settings.colors;

/**
 * Settings › «Кольори»: the preview card of the sample Word, the Colour Sets
 * and the Word Font choice. A tap repaints the whole app at once, this screen
 * and its scroll included.
 */
export default function ColorsScreen() {
  const { colors } = useTokens();
  const router = useRouter();
  const edition = useEditionInEffect();
  const { current, update } = useSettings();
  const sets = colorSetOptions(edition);
  const fonts = wordFontOptions(edition);
  const read = useCallback(
    async (open: Composition) => open.entryCard(shippedEdition.narratorVoiceSample.word),
    [],
  );
  const reading = useCompositionRead(read, 'Could not read the sample Word of the colours screen');
  const card = reading.status === 'ready' ? reading.value : undefined;
  const sample =
    card?.kind === 'word'
      ? { headword: card.model.lemma, definition: card.model.primaryDefinition }
      : undefined;
  return (
    <SafeAreaView
      testID="colors-screen"
      edges={['top']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <View style={styles.bar}>
        <BackHeader
          titleRole="settingsSubTitle"
          title={strings.row}
          back={{
            label: editionStrings.settings.title,
            testID: 'colors-back',
            onPress: () => {
              router.back();
            },
          }}
        />
      </View>
      <ScrollView
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        testID="colors-scroll"
        contentContainerStyle={styles.content}
      >
        <ColorSetPicker
          testID="colors"
          sample={sample}
          sets={sets}
          chosenSet={chosenOf(sets, current.colorSet) ?? current.colorSet}
          onChooseSet={(colorSet) => {
            update({ colorSet });
          }}
          fonts={fonts}
          chosenFont={chosenOf(fonts, current.wordFont) ?? current.wordFont}
          fontLabel={strings.font}
          onChooseFont={(wordFont) => {
            update({ wordFont });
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
