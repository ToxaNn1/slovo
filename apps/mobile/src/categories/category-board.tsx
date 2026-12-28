import { fill, type Category, type Subcategory } from '@slovo/contracts';
import type { CategoryKind } from '@slovo/core';
import {
  CascadeList,
  categoryGrid,
  correctionGrid,
  HeroTiles,
  knownShare,
  QuietScreenHero,
  QuietScreenRow,
  RailBoard,
  type RailBoardCard,
  useListScroll,
  railScreen,
  RailScreenHero,
  shapeAt,
  UndoToastProvider,
  useEdition,
  useTokens,
} from '@slovo/ui';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import { isQuiet, useBlockCategories, useSubcategories } from '@/categories/categories';
import { useCategoryScreen } from '@/categories/category-screen';
import { useComposition } from '@/composition';
import { editionStrings } from '@/edition/edition';
import { ReadFailed } from '@/read-failed';
import { ListTopButton } from '@/shell/list-top';
import { useSegmentParam } from '@/route-params';
import { useOpenScreen } from '@/use-open-screen';

const { dashboard } = editionStrings;
/** The kicker and its count of Entries, «КАТЕГОРІЯ · N слів» or «… виправлень», by the list. */
const kickerOf: Record<CategoryKind, typeof dashboard.categories> = {
  word: dashboard.categories,
  correction: dashboard.correctionCategories,
};
/** The shape pairs of the Category's grid, k1 or k2, whose big shape at its place is the hero's glyph. */
const shapesOf = { word: categoryGrid.shapes, correction: correctionGrid.shapes } as const;

/** Where a Category's screen lies: the Dashboard's stack, «Мій Мікс»'s, the Settings', or over the card whose Card back opened it. */
type CategoryStack = '' | '/mix' | '/settings' | '/card';

/**
 * The id the «Усі слова» tile and its screen take among a Category's
 * Subcategories: no Subcategory has it, as their ids are kebab-case.
 */
const ALL_WORDS = 'all_words';

/** What a Category's screen shows under its hero: its Subcategories' tiles where it has them, all its Words, or one Subcategory's. */
type Shows =
  | { readonly of: 'subcategories'; readonly open: (id: string) => void }
  | { readonly of: 'words' }
  | { readonly of: 'subcategory'; readonly subcategory: Subcategory };

const WORDS: Shows = { of: 'words' };

/** The Category of the kind's list the route's `[categoryId]` names, with its place there. */
function useRouteCategory(of: CategoryKind) {
  const categoryId = useSegmentParam('categoryId');
  const categories = useBlockCategories(of);
  const place = categories.findIndex(({ id }) => id === categoryId);
  return { category: categories[place], place };
}

/**
 * The route of a Category's screen, of Words from its tile on the rail or in
 * k1, of Corrections from its tile in k2 (board 05.1). An id the Language
 * Pack doesn't have, or the kind's Category screens off, returns to the Dashboard.
 * A Subcategory's tile opens its screen on the same `stack`.
 */
export function CategoryRoute({ of, stack = '' }: { of: CategoryKind; stack?: CategoryStack }) {
  const { category, place } = useRouteCategory(of);
  const openScreen = useOpenScreen();
  if (category === undefined) return <Redirect href="/" />;
  const shows: Shows =
    of === 'word'
      ? {
          of: 'subcategories',
          open: (id) => {
            openScreen(`${stack}/category/${category.id}/${id}`);
          },
        }
      : WORDS;
  return <CategoryBoardScreen of={of} category={category} place={place} shows={shows} />;
}

/**
 * The route of a Subcategory's screen (ADR 0239), from its tile on its
 * Category's, or of all the Category's Words, from «Усі слова». An id the
 * Language Pack or the Category doesn't have, or the `subcategories` switch
 * off, returns to the Dashboard.
 */
export function SubcategoryRoute() {
  const { category, place } = useRouteCategory('word');
  const subcategoryId = useSegmentParam('subcategoryId');
  const subcategories = useSubcategories(category);
  const subcategory = subcategories.find(({ id }) => id === subcategoryId);
  if (category === undefined || subcategories.length === 0) return <Redirect href="/" />;
  if (subcategoryId === ALL_WORDS)
    return <CategoryBoardScreen of="word" category={category} place={place} shows={WORDS} />;
  if (subcategory === undefined) return <Redirect href="/" />;
  return (
    <>
      <SubcategoryView categoryId={category.id} subcategoryId={subcategory.id} />
      <CategoryBoardScreen
        of="word"
        category={category}
        place={place}
        shows={{ of: 'subcategory', subcategory }}
      />
    </>
  );
}

/** Tells the statistics each view of a Subcategory's screen, as `ScreenViews` tells its route; draws nothing. */
function SubcategoryView({
  categoryId,
  subcategoryId,
}: {
  categoryId: string;
  subcategoryId: string;
}) {
  const { analytics } = useComposition();
  useFocusEffect(
    useCallback(() => {
      void analytics.subcategoryViewed(categoryId, subcategoryId);
    }, [analytics, categoryId, subcategoryId]),
  );
  return null;
}

/**
 * A Category's screen (board 05.1), of the Words' or the Corrections' list:
 * the filled hero with the Category's shape, «КАТЕГОРІЯ · N …», its name and
 * description, «ЗНАЮ x З n» and «ДОДАТИ» / «У МІКСІ», its live Entries as
 * cards under it in the Language Pack's order. `place` is the Category's
 * place in its list, which picks its shape. An empty Category shows the hero
 * alone, and the counts show once the Entries are read. A quiet Category of
 * Words draws its quiet screen instead (board 05.2 k3): «Категорія»,
 * its name and description, no right button and no progress, its Entries as
 * plain rows. k2 draws no quiet tile, so a Category of Corrections is never
 * quiet. A Category with sorted Words shows a tile per Subcategory in place of
 * the cards, and a Subcategory's screen is the same board over its own Words,
 * its Category's name over its own and no description (ADR 0239).
 */
function CategoryBoardScreen(props: BoardProps) {
  const quiet = props.of === 'word' && isQuiet(props.category);
  return (
    <UndoToastProvider>
      {quiet ? <QuietBoard {...props} /> : <Board {...props} />}
    </UndoToastProvider>
  );
}

interface BoardProps {
  of: CategoryKind;
  category: Category;
  place: number;
  shows: Shows;
}

function Board({ of, category, place, shows }: BoardProps) {
  const subcategory = shows.of === 'subcategory' ? shows.subcategory : undefined;
  const { cards, subcategoryCounts, retry, share, toggleMix, openEntry } = useCategoryScreen(
    of,
    category,
    subcategory,
  );
  const subcategories = useSubcategories(category);
  const scroll = useListScroll<FlatList<RailBoardCard>>();
  const { count } = useEdition();
  const router = useRouter();
  const [glyph] = shapeAt(shapesOf[of], place);
  const strings = dashboard.category;
  const { known, total, done } = knownShare(cards ?? []);
  const read = cards !== undefined;
  const { kicker, count: words } = kickerOf[of];
  /** A tile over its count of Words, read «Музика. 446 слів». */
  const tileOf = (id: string, name: string, holds: number) => {
    const line = count(words, holds);
    return { id, name, count: line, accessibilityLabel: `${name}. ${line}` };
  };
  // A Subcategory without live Words has no tile, and a Category with no sorted Words lists them all.
  const sorted =
    shows.of === 'subcategories' ? subcategories.filter(({ id }) => subcategoryCounts.has(id)) : [];
  if (retry !== undefined)
    return (
      <ReadFailed
        back={{ testID: 'category-back', label: editionStrings.back }}
        onRetry={retry}
        testID="category-error"
      />
    );
  return (
    <RailBoard
      testID="category"
      cards={sorted.length > 0 ? [] : (cards ?? [])}
      empty={
        shows.of === 'subcategories' && sorted.length > 0 ? (
          <HeroTiles
            testID="category-subcategory"
            tiles={[
              ...sorted.map(({ id, displayName }) =>
                tileOf(id, displayName, subcategoryCounts.get(id) ?? 0),
              ),
              tileOf(ALL_WORDS, strings.allWords, total),
            ]}
            onOpen={shows.open}
          />
        ) : undefined
      }
      onOpen={openEntry}
      scroll={scroll}
      corner={<ListTopButton scroll={scroll} />}
      hero={
        <RailScreenHero
          id="category-hero"
          glyph={glyph}
          kicker={
            subcategory !== undefined
              ? category.displayName
              : read
                ? fill(kicker, { count: count(words, total) })
                : ''
          }
          title={(subcategory ?? category).displayName}
          {...(subcategory === undefined && { description: category.description })}
          progress={read ? fill(strings.known, { x: String(known), n: String(total) }) : ''}
          done={done}
          mascot="waits"
          back={{
            testID: 'category-back',
            label: editionStrings.back,
            onPress: () => {
              router.back();
            },
          }}
          action={{
            kind: 'toggle',
            testID: 'category-mix',
            label: { all: strings.inMix, part: strings.partlyInMix, none: strings.add }[share],
            on: share === 'part' ? 'mixed' : share === 'all',
            onPress: toggleMix,
          }}
        />
      }
    />
  );
}

function QuietBoard({ of, category }: { of: CategoryKind; category: Category }) {
  const { cards, retry, openEntry } = useCategoryScreen(of, category);
  const scroll = useListScroll<FlatList<RailBoardCard>>();
  const { list: listRef, onScroll: onListScroll } = scroll;
  const { colors } = useTokens();
  const router = useRouter();
  if (retry !== undefined)
    return (
      <ReadFailed
        back={{ testID: 'category-back', label: editionStrings.back }}
        onRetry={retry}
        testID="category-error"
      />
    );
  return (
    <View testID="category" style={[styles.screen, { backgroundColor: colors.background }]}>
      <CascadeList>
        <FlatList
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
          ref={listRef}
          onScroll={onListScroll}
          onTouchStart={scroll.onTouchStart}
          onScrollBeginDrag={scroll.onScrollBeginDrag}
          data={cards ?? []}
          keyExtractor={({ entryId }) => entryId}
          renderItem={({ item: { entryId, row }, index }) => (
            <QuietScreenRow
              testID={`category-entry-${entryId}`}
              row={row}
              index={index}
              onPress={() => {
                openEntry(entryId);
              }}
            />
          )}
          ListHeaderComponent={
            <QuietScreenHero
              id="category-quiet"
              label={dashboard.category.quiet}
              title={category.displayName}
              description={category.description}
              back={{
                testID: 'category-back',
                label: editionStrings.back,
                onPress: () => {
                  router.back();
                },
              }}
            />
          }
          ListHeaderComponentStyle={styles.hero}
          contentContainerStyle={styles.content}
        />
      </CascadeList>
      <ListTopButton scroll={scroll} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  hero: { marginHorizontal: -railScreen.list.side, marginBottom: railScreen.list.top },
  content: { paddingHorizontal: railScreen.list.side, paddingBottom: railScreen.list.bottom },
});
