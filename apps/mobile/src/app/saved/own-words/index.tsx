import { editionStrings } from '@/edition/edition';
import { useOwnWordCount } from '@/saved/own-words';
import { OwnWordsList } from '@/saved/own-words-list';
import { SavedListScreen } from '@/saved/saved-list-screen';

const { ownWords: strings } = editionStrings;

/** «Мої слова» on their own screen, where Collections on theirs open them: a back link to Saved, the title with their count, then the list. */
export default function OwnWordsScreen() {
  return (
    <SavedListScreen
      name="own-words"
      title={strings.title}
      aside={{ kind: 'count', value: useOwnWordCount(), forms: strings.count }}
      list={(header) => <OwnWordsList header={header} />}
    />
  );
}
