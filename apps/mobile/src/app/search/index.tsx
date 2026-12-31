import {
  EmptyState,
  EntryRow,
  FeedError,
  LabelChip,
  OwnWordRow,
  RecentQueries,
  SearchField,
  SearchLabel,
  SearchSuggestions,
  roleTextSize,
  minTouchTarget,
  space,
  typeStyle,
  useEdition,
  useTokens,
  useListScroll,
} from '@slovo/ui';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Keyboard,
  Pressable,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { editionStrings } from '@/edition/edition';
import { useEditionInEffect } from '@/edition/remote-switches';
import { MascotAs } from '@/mascot-as';
import { useOwnWordForm } from '@/saved/own-word-form';
import { ListTopButton } from '@/shell/list-top';
import { useSystemBarRoom } from '@/system-bar-room';
import {
  resultLabel,
  searchEntryHref,
  useOpenSearchResult,
  useRecentQueries,
  useSearchScreen,
  type SearchGroup,
  type SearchResult,
  type SearchScreenModel,
} from '@/search/search';

const { search: strings, ownWords: ownWordStrings } = editionStrings;

/**
 * Search («Пошук»), from the magnifier of the «Стрічка» header (board 09,
 * screens 78 and 79): the field with «Скасувати», which closes Search, and
 * under a label what it shows. The empty field lists the recent queries under
 * «Нещодавно» with «Очистити»; a tap on one runs it again. With none kept
 * yet, it shows the shouting Rupor, «Що шукаємо?» and suggested searches,
 * each of which runs on a tap. A query too short
 * reads «Продовжуй вводити»; what it finds comes under «Знайдено», each kind
 * in its group under its chip, «Мої слова» first and «За значенням» last; a query
 * that finds nothing reads «Нічого не знайдено» with the sleeping Rupor and,
 * while Own Words are on in effect, «Додати моє слово», whose form opens with the
 * query. A result opens its Entry card or its Own Word, which makes nothing Seen, and keeps the query
 * among the recent ones. A search that fails shows the error with a retry.
 */
export default function SearchScreen() {
  const [query, setQuery] = useState('');
  const systemBar = useSystemBarRoom();
  const model = useSearchScreen(query);
  const openResult = useOpenSearchResult(query);
  const fieldEmpty = query.trim() === '';
  const recent = useRecentQueries(fieldEmpty);
  const { colors } = useTokens();
  const router = useRouter();
  const ownWordsShown = useEditionInEffect().isFeatureEnabled('ownWords');
  const ownWordForm = useOwnWordForm(searchEntryHref);
  const scroll = useListScroll<SectionList<SearchResult, SearchGroup>>();
  const { list: listRef, onScroll: onListScroll } = scroll;

  return (
    <SafeAreaView
      testID="search"
      edges={['top']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <SectionList<SearchResult, SearchGroup>
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        ref={listRef}
        onScroll={onListScroll}
        onTouchStart={scroll.onTouchStart}
        onScrollBeginDrag={scroll.onScrollBeginDrag}
        contentContainerStyle={[
          { paddingBottom: space[8] + systemBar },
          styles.content,
          ownWordsShown && !fieldEmpty && model.state === 'nothingFound' && styles.overKeyboard,
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        sections={!fieldEmpty && model.state === 'found' ? model.groups : []}
        keyExtractor={(result) => (result.kind === 'ownWord' ? result.ownWordId : result.entryId)}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section: { name, title } }) => (
          <View style={styles.group}>
            <LabelChip
              testID={`search-group-${name}`}
              text={title}
              accessibilityLabel={title}
              accessibilityRole="header"
              size="roomy"
            />
          </View>
        )}
        renderItem={({ item, section: { name } }) => {
          const onPress = () => {
            openResult(item);
          };
          return item.kind === 'ownWord' ? (
            <OwnWordRow word={item} onPress={onPress} />
          ) : (
            <EntryRow
              testID={`${name === 'byMeaning' ? 'search-meaning' : 'search-result'}-${item.entryId}`}
              row={item}
              accessibilityLabel={resultLabel(item)}
              onPress={onPress}
            />
          );
        }}
        ListHeaderComponent={
          <>
            <SearchHeader
              query={query}
              onQueryChange={setQuery}
              onCancel={() => {
                router.back();
              }}
            />
            {fieldEmpty ? (
              recent.queries !== undefined &&
              recent.queries.length > 0 && (
                <View style={styles.label}>
                  <SearchLabel testID="search-label" text={strings.recent} onClear={recent.clear} />
                  <RecentQueries queries={recent.queries} onRun={setQuery} />
                </View>
              )
            ) : (
              <StateLabel model={model} />
            )}
          </>
        }
        ListEmptyComponent={
          fieldEmpty ? (
            recent.queries?.length === 0 ? (
              <Welcome onRun={setQuery} />
            ) : undefined
          ) : model.state === 'nothingFound' ? (
            <NothingFound
              tooShortForMeaning={model.tooShortForMeaning}
              onAdd={
                ownWordsShown
                  ? () => {
                      // The keyboard of the field would stand over the form.
                      Keyboard.dismiss();
                      ownWordForm.add(query.trim());
                    }
                  : undefined
              }
            />
          ) : model.state === 'failed' ? (
            <FeedError
              title={editionStrings.loadFailed.title}
              message={editionStrings.loadFailed.message}
              retry={editionStrings.loadFailed.retry}
              onRetry={model.retry}
              testID="search-error"
            />
          ) : undefined
        }
      />
      <ListTopButton scroll={scroll} />
      {ownWordForm.sheet}
    </SafeAreaView>
  );
}

/** Above the results: the field and «Скасувати», which closes Search. */
function SearchHeader({
  query,
  onQueryChange,
  onCancel,
}: {
  query: string;
  onQueryChange: (query: string) => void;
  onCancel: () => void;
}) {
  const tokens = useTokens();
  const { voice } = useEdition();
  return (
    <View style={styles.header}>
      <View style={styles.field}>
        <SearchField
          testID="search-field"
          label={strings.title}
          placeholder={strings.inputPlaceholder}
          value={query}
          onChangeText={onQueryChange}
          returnKeyType="search"
        />
      </View>
      <Pressable
        testID="search-cancel"
        accessibilityRole="button"
        accessibilityLabel={strings.cancel}
        {...voice}
        onPress={onCancel}
        style={styles.cancel}
      >
        {/* Capped as the field is, so at the largest text size the field keeps its row (#2257). */}
        <Text
          {...roleTextSize('searchCancel')}
          numberOfLines={1}
          style={[typeStyle('searchCancel', tokens), { color: tokens.colors.ink }]}
        >
          {strings.cancel}
        </Text>
      </Pressable>
    </View>
  );
}

/** The label over a typed query: «Продовжуй вводити» or «Знайдено»; none while searching or for nothing found. */
function StateLabel({ model }: { model: SearchScreenModel }) {
  const text =
    model.state === 'keepTyping'
      ? strings.keepTyping
      : model.state === 'found'
        ? strings.found
        : undefined;
  if (text === undefined) return null;
  return (
    <View style={styles.label}>
      <SearchLabel testID="search-label" text={text} />
    </View>
  );
}

/**
 * «Нічого не знайдено» with the sleeping Rupor and the hint, for a query that
 * found nothing, with «Додати моє слово» while it is offered; a query too
 * short for «За значенням» also hears that it searches from three letters.
 * VoiceOver stays in the field while the reader types, so the screen says it
 * aloud.
 */
function NothingFound({
  tooShortForMeaning,
  onAdd,
}: {
  tooShortForMeaning: boolean;
  /** Opens the form of an Own Word; without it nothing is offered. */
  onAdd: (() => void) | undefined;
}) {
  const hint = onAdd === undefined ? strings.nothingFoundHint : ownWordStrings.search.hint;
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(strings.nothingFound);
  }, []);
  return (
    <View style={onAdd === undefined ? styles.centred : styles.raised}>
      <EmptyState
        testID="search-nothing-found"
        mascot={(width) => <MascotAs state="sleeps" width={width} />}
        title={strings.nothingFound}
        message={tooShortForMeaning ? `${hint} ${strings.nothingFoundShortQueryHint}` : hint}
        {...(onAdd !== undefined && {
          action: {
            label: ownWordStrings.search.add,
            icon: 'plus' as const,
            testID: 'search-add-own-word',
            onPress: onAdd,
          },
        })}
      />
    </View>
  );
}

/**
 * The empty field while no query is kept yet: the shouting Rupor, «Що
 * шукаємо?», its line and the suggested searches, each of which runs on a tap.
 */
function Welcome({ onRun }: { onRun: (query: string) => void }) {
  return (
    <EmptyState
      testID="search-welcome"
      mascot={(width) => <MascotAs state="shouts" width={width} />}
      title={strings.emptyTitle}
      message={strings.emptyMessage}
    >
      <SearchSuggestions queries={strings.suggestions} onRun={onRun} />
    </EmptyState>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  // The list grows to the screen, so «Нічого не знайдено» sits in the middle of it.
  content: { flexGrow: 1 },
  // With «Додати моє слово» it stands under the field, as the mock-up draws it: in the
  // middle the keyboard of the field covered the button on an iPhone SE.
  overKeyboard: { flexGrow: 0 },
  centred: { flexGrow: 1 },
  // It also gives up some of the room over the Mascot, or the keyboard cuts the button's
  // lower edge there.
  raised: { marginTop: -space[4] },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: space[3],
    paddingHorizontal: space[4],
    paddingTop: space[1],
  },
  field: { flex: 1, minWidth: 0 },
  cancel: { minHeight: minTouchTarget, justifyContent: 'center', flexShrink: 0 },
  label: { marginHorizontal: space[5], marginTop: space[3] },
  group: { flexDirection: 'row', marginHorizontal: space[6], marginTop: space[4] },
});
