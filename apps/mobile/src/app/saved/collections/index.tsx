import { space } from '@slovo/ui';
import { StyleSheet, View } from 'react-native';

import { editionStrings } from '@/edition/edition';
import { CollectionsBoard } from '@/saved/collections-board';
import { SavedListScreen } from '@/saved/saved-list-screen';

/** Collections on their own screen, where a link opens them: a back link to Saved, the title, then the grid. */
export default function CollectionsScreen() {
  return (
    <SavedListScreen
      name="collections"
      title={editionStrings.collections.title}
      aside={{ kind: 'none' }}
      list={(header) => (
        <CollectionsBoard header={(tool) => <View style={styles.header}>{header(tool)}</View>} />
      )}
    />
  );
}

const styles = StyleSheet.create({
  // Air between the title and the cards.
  header: { paddingBottom: space[3] },
});
