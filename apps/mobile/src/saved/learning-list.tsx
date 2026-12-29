import { MascotAs } from '@/mascot-as';
import type { DueQuestion, LearningItem } from '@slovo/core';
import {
  DueQuizCard,
  DueQuizSheet,
  EmptyState,
  LearningRow,
  OwnWordRow,
  scrollToTopRoom,
  space,
  useListScroll,
  UndoToastProvider,
  useUndoToast,
} from '@slovo/ui';
import { useRef, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import { editionStrings } from '@/edition/edition';
import { useOpenEntry } from '@/entry-ahead';
import type { ListHeader } from '@/saved/list-header';
import { useDueQuiz } from '@/saved/due-quiz';
import { useLearningList } from '@/saved/learning';
import { ListTopButton } from '@/shell/list-top';
import { useOpenScreen } from '@/use-open-screen';

const { learning: strings } = editionStrings;

/**
 * The «Вчу» list: every Entry and Own Word the reader is learning, the next Review first,
 * each row with its meaning and its Review day on a chip (board 09). A tap opens its screen. The list is the
 * Core's own: it has no rename, delete or swipe action, and an Entry leaves it
 * once it is Learned or its mark is removed. Over the rows, while Words are
 * due today, the Due Quiz card «Перевір себе» opens its sheet, which asks the
 * questions as they were when it opened, marks the Words once it has slid
 * away and ends with a toast.
 */
export function LearningList({ header }: { header: ListHeader }) {
  return (
    <UndoToastProvider>
      <Learning header={header} />
    </UndoToastProvider>
  );
}

function Learning({ header }: { header: ListHeader }) {
  const list = useLearningList();
  const openEntry = useOpenEntry();
  const openScreen = useOpenScreen();
  const scroll = useListScroll<FlatList<LearningItem>>();
  const { list: listRef, onScroll: onListScroll } = scroll;
  const dueQuiz = useDueQuiz();
  const showToast = useUndoToast();
  const [asking, setAsking] = useState<{
    readonly questions: readonly DueQuestion[];
    readonly opening: number;
  }>();
  const [visible, setVisible] = useState(false);
  // The result of the Due Quiz «Готово» ended, until its sheet has slid away.
  const result = useRef<string>(undefined);
  const top = header(null);

  return (
    <>
      <FlatList
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        ref={listRef}
        onScroll={onListScroll}
        onTouchStart={scroll.onTouchStart}
        onScrollBeginDrag={scroll.onScrollBeginDrag}
        testID="learning"
        data={list}
        keyExtractor={(item) => (item.kind === 'entry' ? item.entry.entryId : item.word.ownWordId)}
        // Each batch of rows is a commit of its own: a few rows at a time over about three
        // screens around the visible one, in place of ten rows a batch over ten screens,
        // so the rows that follow the tab's first frame never hold a frame long.
        windowSize={7}
        maxToRenderPerBatch={4}
        renderItem={({ item }) =>
          item.kind === 'entry' ? (
            <LearningRow
              entry={item.entry}
              onPress={() => {
                openEntry(item.entry.entryId, `/saved/learning/${item.entry.entryId}`);
              }}
            />
          ) : (
            <OwnWordRow
              word={item.word}
              dayShown
              onPress={() => {
                openScreen(`/saved/own-words/${item.word.ownWordId}`);
              }}
            />
          )
        }
        ListHeaderComponent={
          dueQuiz.card.kind === 'none' ? (
            top
          ) : (
            <>
              {top}
              {/* Until its questions are asked the card keeps its place unseen and takes no touch,
                  so the rows never move under it as it comes (Saved tab, 27.12). */}
              <View
                style={[styles.dueQuiz, dueQuiz.card.kind === 'kept' && styles.kept]}
                pointerEvents={dueQuiz.card.kind === 'kept' ? 'none' : 'auto'}
                accessibilityElementsHidden={dueQuiz.card.kind === 'kept'}
                importantForAccessibility={
                  dueQuiz.card.kind === 'kept' ? 'no-hide-descendants' : 'auto'
                }
              >
                <DueQuizCard
                  count={dueQuiz.card.count}
                  onStart={() => {
                    setAsking({
                      questions: dueQuiz.questions,
                      opening: (asking?.opening ?? 0) + 1,
                    });
                    setVisible(true);
                  }}
                />
              </View>
            </>
          )
        }
        ListEmptyComponent={
          <EmptyState
            mascot={(width) => <MascotAs state="sleeps" width={width} />}
            testID="learning-empty"
            title={strings.empty.title}
            message={strings.empty.message}
          />
        }
        contentContainerStyle={styles.content}
      />
      <ListTopButton scroll={scroll} overTabBar />
      {asking !== undefined && (
        <DueQuizSheet
          key={asking.opening}
          visible={visible}
          questions={asking.questions}
          onAnswer={dueQuiz.answer}
          onDone={(message) => {
            result.current = message;
            setVisible(false);
          }}
          onClose={() => {
            setVisible(false);
          }}
          // The answers mark their Words and the result shows once the sheet has slid away: a
          // toast raised under the closing sheet was never seen (app pass 06.12), and the marks
          // redraw the list, which held up every tap of the sheet (screen recording, 10.12).
          onDismissed={() => {
            dueQuiz.settle();
            const message = result.current;
            result.current = undefined;
            if (message !== undefined) showToast({ look: 'plate', message });
          }}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  // The list grows to the screen, so an empty state sits in the middle of it.
  // The last row scrolls clear of «Нагору».
  content: { flexGrow: 1, paddingBottom: scrollToTopRoom },
  dueQuiz: { paddingHorizontal: space[4], paddingBottom: space[3] },
  kept: { opacity: 0 },
});
