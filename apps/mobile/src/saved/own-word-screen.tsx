import type { OwnWord } from '@slovo/core';
import {
  BackLink,
  CornerActions,
  EdgeSwipeBack,
  EmptyState,
  OwnWordCard,
  OwnWordMenuSheet,
  space,
  useHaptics,
  useTokens,
} from '@slovo/ui';
import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { editionStrings } from '@/edition/edition';
import { MascotAs } from '@/mascot-as';
import { useCollectionAction } from '@/saved/collection-action';
import { useOwnWordForm } from '@/saved/own-word-form';
import { useOwnWordScreen, type OwnWordScreenModel } from '@/saved/own-words';

const { ownWords: strings } = editionStrings;

/**
 * Where an Own Word opens, with the route its Entries open on: `link` is the
 * screen beside the tabs, from the Feed, a notification or the widget.
 */
const entriesOf = { link: '/entry', saved: '/saved/learning', search: '/search' } as const;

/**
 * An Own Word's screen: its card with «До колекції» and «⋯» in the corner,
 * «Не знаю» and «Знаю» under it. «⋯» holds «Змінити» and «Видалити». A deleted
 * word leaves «Повернути» in its place, so nothing asks before it goes; a word
 * the reader has not says so over «Назад».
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
  const form = useOwnWordForm(
    (entryId) => `${entriesOf[stack]}/${entryId}?back=${encodeURIComponent(strings.one)}`,
  );
  const leave = useCallback(() => {
    if (router.canGoBack()) router.back();
    // A word a link opened at launch has nothing under it.
    else if (stack === 'link') router.navigate('/feed');
    else router.replace('/saved');
  }, [router, stack]);

  const screen = (
    <SafeAreaView
      testID="own-word-screen"
      edges={['top', 'bottom']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <View style={styles.bar}>
        <BackLink testID="own-word-back" label={back} onPress={leave} />
      </View>
      {model.state === 'word' ? (
        <ShownWord model={model} onEdit={form.edit} />
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
          accessibilityLabel={strings.one}
        >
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
      )}
      {form.sheet}
    </SafeAreaView>
  );
  // On a stack the native swipe goes back; beside the tabs there is none.
  if (stack !== 'link') return screen;
  return (
    <EdgeSwipeBack testID="own-word-edge-swipe" onBack={leave}>
      {screen}
    </EdgeSwipeBack>
  );
}

/**
 * The card of a word the reader has, with its corner: the «До колекції» sheet
 * and the «⋯» menu. The form of «Змінити» opens, and «Видалити» deletes, once
 * the menu has slid away, as one modal at a time is presented.
 */
function ShownWord({
  model: { word, mark, remove },
  onEdit,
}: {
  model: Extract<OwnWordScreenModel, { state: 'word' }>;
  onEdit: (word: OwnWord) => void;
}) {
  const haptics = useHaptics();
  const collection = useCollectionAction(word.ownWordId, 'own-word-to-collection');
  const [menuOpen, setMenuOpen] = useState(false);
  const [chosen, setChosen] = useState<'edit' | 'delete'>();
  const choose = (action: 'edit' | 'delete') => {
    setChosen(action);
    setMenuOpen(false);
  };
  return (
    <>
      <OwnWordCard
        word={word}
        onMark={(next) => {
          haptics.selection();
          mark(next);
        }}
        corner={
          <CornerActions
            testID="own-word-corner"
            collection={collection.button}
            onMore={() => {
              setChosen(undefined);
              setMenuOpen(true);
            }}
          />
        }
      />
      <OwnWordMenuSheet
        visible={menuOpen}
        word={word}
        onEdit={() => {
          choose('edit');
        }}
        onDelete={() => {
          haptics.impactMedium();
          choose('delete');
        }}
        onClose={() => {
          setMenuOpen(false);
        }}
        onDismissed={() => {
          setChosen(undefined);
          if (chosen === 'edit') onEdit(word);
          if (chosen === 'delete') remove();
        }}
      />
      {collection.sheet}
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  bar: { alignItems: 'flex-start', paddingHorizontal: space[3], paddingTop: space[2] },
  content: { flexGrow: 1, paddingBottom: space[8] },
});
