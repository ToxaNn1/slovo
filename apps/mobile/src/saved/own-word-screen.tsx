import type { OwnWord } from '@slovo/core';
import {
  BackLink,
  CollectionSheet,
  EmptyState,
  OwnWordCard,
  space,
  useHaptics,
  useTokens,
} from '@slovo/ui';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { editionStrings } from '@/edition/edition';
import { MascotAs } from '@/mascot/mascot';
import { refusalText } from '@/saved/collection-refusal';
import { useEntryCollections } from '@/saved/collections';
import { useOwnWordForm } from '@/saved/own-word-form';
import { useOwnWordScreen } from '@/saved/own-words';

const { ownWords: strings, collections: collectionStrings, favorites } = editionStrings;

/** The stacks an Own Word opens in, with the route its Entries open on. */
const entriesOf = { saved: '/saved/learning', search: '/search' } as const;

/**
 * An Own Word's screen: the word, «Не знаю» and «Знаю», then «До колекції»,
 * «Змінити» and «Видалити». A deleted word leaves «Повернути» in its place, so
 * nothing asks before it goes; a word the reader has not says so over «Назад».
 */
export function OwnWordScreen({
  ownWordId,
  stack,
  back,
}: {
  ownWordId: string;
  stack: keyof typeof entriesOf;
  /** The name of the link back. */
  back: string;
}) {
  const { colors } = useTokens();
  const router = useRouter();
  const haptics = useHaptics();
  const model = useOwnWordScreen(ownWordId);
  const [filing, setFiling] = useState(false);
  const form = useOwnWordForm(
    (entryId) => `${entriesOf[stack]}/${entryId}?back=${encodeURIComponent(strings.one)}`,
  );
  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/saved');
  };

  return (
    <SafeAreaView
      testID="own-word-screen"
      edges={['top']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <View style={styles.bar}>
        <BackLink testID="own-word-back" label={back} onPress={leave} />
      </View>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        accessibilityLabel={strings.one}
      >
        {model.state === 'word' && (
          <OwnWordCard
            word={model.word}
            onMark={(mark) => {
              haptics.selection();
              model.mark(mark);
            }}
            actions={[
              {
                testID: 'own-word-to-collection',
                label: favorites.select.toCollection,
                onPress: () => {
                  setFiling(true);
                },
              },
              {
                testID: 'own-word-edit',
                label: strings.screen.edit,
                onPress: () => {
                  form.edit(model.word);
                },
              },
              {
                testID: 'own-word-delete',
                label: strings.screen.delete,
                onPress: () => {
                  haptics.impactMedium();
                  setFiling(false);
                  model.remove();
                },
              },
            ]}
          />
        )}
        {model.state === 'deleted' && (
          <EmptyState
            testID="own-word-deleted"
            mascot={(width) => <MascotAs state="waits" width={width} />}
            title={strings.screen.deleted.title}
            message={strings.screen.deleted.message}
            action={{
              testID: 'own-word-undo',
              label: strings.screen.deleted.undo,
              onPress: () => {
                haptics.selection();
                model.undo();
              },
            }}
          />
        )}
        {model.state === 'gone' && (
          <EmptyState
            testID="own-word-gone"
            mascot={(width) => <MascotAs state="sleeps" width={width} />}
            title={strings.screen.gone.title}
            message={strings.screen.gone.message}
            action={{ testID: 'own-word-gone-back', label: editionStrings.back, onPress: leave }}
          />
        )}
      </ScrollView>
      {form.sheet}
      {model.state === 'word' && (
        <FilingSheet
          word={model.word}
          visible={filing}
          onClose={() => {
            setFiling(false);
          }}
        />
      )}
    </SafeAreaView>
  );
}

/** The «До колекції» sheet, as an Entry's own. */
function FilingSheet({
  word: { ownWordId, text },
  visible,
  onClose,
}: {
  word: OwnWord;
  visible: boolean;
  onClose: () => void;
}) {
  const filing = useEntryCollections(ownWordId);
  return (
    <CollectionSheet
      visible={visible}
      entryTitle={text}
      collections={filing.collections}
      isFiled={filing.isFiled}
      onToggle={filing.setFiled}
      onCreate={async (name) => {
        const result = await filing.create(name);
        return result.ok ? undefined : refusalText(collectionStrings.sheet.refusal, result.reason);
      }}
      onClose={onClose}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  bar: { alignItems: 'flex-start', paddingHorizontal: space[3], paddingTop: space[2] },
  content: { flexGrow: 1, paddingBottom: space[8] },
});
