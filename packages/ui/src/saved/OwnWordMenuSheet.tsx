import type { OwnWord } from '@slovo/core';

import { capitalised } from '../entries/capitalised';
import { CardMenuSheet } from '../knowledge/CardMenuSheet';
import { useEdition } from '../providers/EditionProvider';

/**
 * The sheet the «⋯» button of an Own Word's screen opens, as an Entry's:
 * «Змінити» and «Видалити», the delete in red. An item asks for its action;
 * the caller closes the sheet, and `onDismissed` runs once it has slid away.
 */
export function OwnWordMenuSheet({
  visible,
  word,
  onEdit,
  onDelete,
  onClose,
  onDismissed,
}: {
  visible: boolean;
  word: OwnWord;
  onEdit: () => void;
  onDelete: () => void;
  onClose: () => void;
  onDismissed?: (() => void) | undefined;
}) {
  const { strings, voice } = useEdition();
  const { screen } = strings.ownWords;
  return (
    <CardMenuSheet
      visible={visible}
      title={capitalised(word.text, voice.accessibilityLanguage)}
      rows={[
        { key: 'edit', label: screen.edit, icon: 'edit', onPress: onEdit },
        {
          key: 'delete',
          label: screen.delete,
          icon: 'delete',
          tone: 'destructive',
          onPress: onDelete,
        },
      ]}
      onClose={onClose}
      onDismissed={onDismissed}
      testID="own-word-menu"
      rowsTestID="own-word"
    />
  );
}
