import type { Knowledge } from '../knowledge/knowledge';
import type { OwnWords } from '../own-words/own-words';
import type { Asked } from './answer-form';

/**
 * The Knowledge Mark an answer writes, in a Game's Round and a Quick Question
 * alike: a right answer confirms the Entry (ADR 0066), a wrong one marks it Unknown.
 */
export const markAnswer = (
  knowledge: Pick<Knowledge, 'answer' | 'confirm'>,
  entryId: string,
  right: boolean,
): Promise<void> => (right ? knowledge.confirm(entryId) : knowledge.answer(entryId, 'unknown'));

/**
 * The mark a Round's answer writes: an Entry's, or an Own Word's, which has no
 * confirmation, so a right answer leaves it as it is.
 */
export async function markRound(
  {
    knowledge,
    ownWords,
  }: {
    knowledge: Pick<Knowledge, 'answer' | 'confirm'>;
    ownWords: Pick<OwnWords, 'mark'>;
  },
  { entry, right }: { readonly entry: Asked; readonly right: boolean },
): Promise<void> {
  if (entry.kind !== 'ownWord') await markAnswer(knowledge, entry.id, right);
  else if (!right) await ownWords.mark(entry.ownWordId, 'unknown');
}
