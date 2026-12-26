import type { OwnWord } from '@slovo/core';
import {
  Button,
  EmptyState,
  OwnWordRow,
  ownWordDrawing,
  scrollToTopRoom,
  space,
  useListScroll,
} from '@slovo/ui';
import { FlatList, StyleSheet, View } from 'react-native';

import { editionStrings } from '@/edition/edition';
import { MascotAs } from '@/mascot/mascot';
import type { ListHeader } from '@/saved/list-header';
import { useOwnWordForm } from '@/saved/own-word-form';
import { OwnWordPlacesRow } from '@/saved/own-word-places';
import { useOwnWordList } from '@/saved/own-words';
import { ListTopButton } from '@/shell/list-top';
import { useOpenScreen } from '@/use-open-screen';

const { ownWords: strings } = editionStrings;
const back = encodeURIComponent(editionStrings.tabs.saved);
/** An Entry opened from the form lies on the Saved stack, on the route of the «Вчу» list. */
const entryHref = (entryId: string) => `/saved/learning/${entryId}?back=${back}`;

/**
 * «Мої слова» (mock-up 10.1 А): «Додати слово» and «Де показувати» over the
 * reader's Own Words, newest first, each with the day of its next Review. A
 * tap opens the word's screen. With none yet, Rupor says what they are for
 * over «Додати слово» alone.
 */
export function OwnWordsList({ header }: { header: ListHeader }) {
  const list = useOwnWordList();
  const openScreen = useOpenScreen();
  const form = useOwnWordForm(entryHref);
  const scroll = useListScroll<FlatList<OwnWord>>();
  const { list: listRef, onScroll } = scroll;
  const add = () => {
    form.add();
  };

  return (
    <>
      <FlatList
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        ref={listRef}
        onScroll={onScroll}
        onTouchStart={scroll.onTouchStart}
        onScrollBeginDrag={scroll.onScrollBeginDrag}
        testID="own-words"
        data={list}
        keyExtractor={(word) => word.ownWordId}
        // As the other Saved lists: a few rows at a time over about three screens.
        windowSize={7}
        maxToRenderPerBatch={4}
        renderItem={({ item }) => (
          <OwnWordRow
            word={item}
            dayShown
            onPress={() => {
              openScreen(`/saved/own-words/${item.ownWordId}`);
            }}
          />
        )}
        ListHeaderComponent={
          <>
            {header(null)}
            {list.length > 0 && (
              <View style={styles.add}>
                <Button testID="own-words-add" label={strings.add} icon="plus" onPress={add} />
                <OwnWordPlacesRow />
              </View>
            )}
          </>
        }
        ListEmptyComponent={
          <EmptyState
            mascot={(width) => <MascotAs state="waits" width={width} />}
            testID="own-words-empty"
            title={strings.empty.title}
            message={strings.empty.message}
            action={{ label: strings.add, icon: 'plus', testID: 'own-words-add', onPress: add }}
          />
        }
        contentContainerStyle={styles.content}
      />
      <ListTopButton scroll={scroll} overTabBar />
      {form.sheet}
    </>
  );
}

const styles = StyleSheet.create({
  // The list grows to the screen, so an empty state sits in the middle of it.
  // The last row scrolls clear of «Нагору».
  content: { flexGrow: 1, paddingBottom: scrollToTopRoom },
  add: {
    gap: ownWordDrawing.addBottom,
    paddingHorizontal: space[5],
    paddingTop: space[2],
    paddingBottom: ownWordDrawing.addBottom,
  },
});
