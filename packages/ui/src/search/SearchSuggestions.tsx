import { StyleSheet, View } from 'react-native';

import { Chip } from '../primitives/Chip';
import { space } from '../tokens';

/**
 * The suggested searches of the empty Search screen, under its Mascot and its
 * line while no query is kept yet: one chip a query, centred and wrapping. A
 * tap on a chip runs its query.
 */
export function SearchSuggestions({
  queries,
  onRun,
}: {
  queries: readonly string[];
  onRun: (query: string) => void;
}) {
  return (
    <View style={styles.row}>
      {queries.map((query) => (
        <Chip
          key={query}
          testID={`search-suggestion-${query}`}
          label={query}
          on={false}
          onPress={() => {
            onRun(query);
          }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: space[2],
  },
});
