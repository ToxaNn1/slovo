import { editionStrings } from '@/edition/edition';
import { SavedListScreen } from '@/saved/saved-list-screen';
import { useWordOfTheDayArchive } from '@/saved/word-of-the-day-archive';
import { WordOfTheDayArchiveList } from '@/saved/word-of-the-day-archive-list';

const { wordOfTheDayArchive: strings } = editionStrings;

/**
 * «Слова дня» on its own screen: a back link to Saved, the title with how
 * many days the archive holds, as the other Saved lists show it, then the list.
 */
export default function WordOfTheDayArchiveScreen() {
  const days = useWordOfTheDayArchive();
  return (
    <SavedListScreen
      name="words-of-the-day"
      title={strings.title}
      aside={{ kind: 'count', value: days.length, forms: strings.count }}
      list={(header) => <WordOfTheDayArchiveList header={header} />}
    />
  );
}
