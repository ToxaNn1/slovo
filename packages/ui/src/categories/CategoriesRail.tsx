import { ScrollView, StyleSheet, View } from 'react-native';

import { RailHeader } from '../dashboard/RailHeader';
import { useEdition } from '../providers/EditionProvider';
import { categoryCover, categoryTile, dashboard } from '../tokens';
import { CategoryCover } from './CategoryCover';
import type { GridTile } from './CategoryGrid';

const { rail } = categoryCover;

/**
 * The Categories rail of the Dashboard (spec #1604): «Категорії» with the
 * number of Categories, a button that opens the grid of them all, over a
 * horizontal row of tiles, one per Category, each with its picture. A tile opens its Category; it shows no count.
 */
export function CategoriesRail({
  tiles,
  onOpenAll,
  onOpen,
}: {
  tiles: readonly GridTile[];
  onOpenAll: () => void;
  onOpen: (id: string) => void;
}) {
  const { strings } = useEdition();
  const { title } = strings.dashboard.categories;
  return (
    <>
      <RailHeader
        testID="dashboard-categories-title"
        title={title}
        note={String(tiles.length)}
        onPress={onOpenAll}
      />
      <ScrollView
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        testID="dashboard-categories"
        horizontal
        contentContainerStyle={styles.rail}
      >
        {tiles.map(({ id, name, accessibilityLabel }) => (
          <View key={id} style={{ width: rail.width }}>
            <CategoryCover
              testID={`dashboard-category-${id}`}
              categoryId={id}
              name={name}
              accessibilityLabel={accessibilityLabel}
              height={rail.height}
              radius={rail.radius}
              onPress={() => {
                onOpen(id);
              }}
            />
          </View>
        ))}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  rail: {
    gap: categoryTile.gap,
    paddingHorizontal: dashboard.side,
    paddingBottom: dashboard.railBottom,
  },
});
