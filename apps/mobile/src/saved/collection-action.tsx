import { CollectionButton, CollectionSheet } from '@slovo/ui';
import { useState, type ReactNode } from 'react';

import { editionStrings } from '../edition/edition';
import { refusalText } from './collection-refusal';
import { useEntryCollections } from './collections';

/**
 * The «До колекції» button of the corner of a card, an Entry's or an Own
 * Word's by its id, filled once it is in a Collection, and the sheet it opens.
 */
export function useCollectionAction(
  entryId: string,
  testID?: string,
): {
  button: ReactNode;
  sheet: ReactNode;
} {
  const [open, setOpen] = useState(false);
  const filing = useEntryCollections(entryId);
  return {
    button: (
      <CollectionButton
        filed={filing.collections.some(({ id }) => filing.isFiled(id))}
        onPress={() => {
          setOpen(true);
        }}
        {...(testID === undefined ? {} : { testID })}
      />
    ),
    sheet: (
      <CollectionSheet
        visible={open}
        collections={filing.collections}
        isFiled={filing.isFiled}
        onToggle={filing.setFiled}
        onClose={() => {
          setOpen(false);
        }}
        onCreate={async (name) => {
          const result = await filing.create(name);
          return result.ok
            ? undefined
            : refusalText(editionStrings.collections.sheet.refusal, result.reason);
        }}
      />
    ),
  };
}
