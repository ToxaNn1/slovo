import type { Word } from '@slovo/contracts';

import { buildCorrectionCard } from '../entries/correction-card';
import type { Entries, ShownEntry } from '../entries/entries';
import { buildIdiomCard } from '../entries/idiom-card';
import { buildSynonymRowCard } from '../entries/synonym-row-card';
import { buildTipCard } from '../entries/tip-card';
import { buildWordCard } from '../entries/word-card';
import type { LocalDate } from '../local-date';
import type { AnyEntryCard, EntryFeedCard, WordFeedCard } from './feed-card';

/**
 * The card of an Entry, built from the Language Pack's Entries. The card of a
 * Word on the day it is the Word of the Day carries that day.
 */
export async function buildEntryCard(
  entries: Entries,
  entry: Word,
  wordOfTheDay?: LocalDate,
): Promise<WordFeedCard>;
export async function buildEntryCard(entries: Entries, entry: ShownEntry): Promise<EntryFeedCard>;
export async function buildEntryCard(
  entries: Entries,
  entry: ShownEntry,
  wordOfTheDay?: LocalDate,
): Promise<EntryFeedCard> {
  const entryId = entry.id;
  if (entry.kind === 'correction') {
    const model = await buildCorrectionCard({ correction: entry, entries });
    return { kind: 'correction', entryId, model };
  }
  if (entry.kind === 'idiom') return { kind: 'idiom', entryId, model: buildIdiomCard(entry) };
  const model = await buildWordCard({ word: entry, entries });
  return wordOfTheDay === undefined
    ? { kind: 'word', entryId, model }
    : { kind: 'word', entryId, model, wordOfTheDay };
}

/**
 * The card of an Entry of any kind, built from the Language Pack's Entries,
 * or nothing when the Language Pack doesn't have it.
 */
export async function buildFeedCard(
  entries: Entries,
  id: string,
): Promise<AnyEntryCard | undefined> {
  const entry = await entries.get(id);
  if (entry !== undefined) return buildEntryCard(entries, entry);
  const rowOrTip = await entries.getSynonymRowOrTip(id);
  if (rowOrTip?.kind === 'synonymRow') {
    const model = await buildSynonymRowCard({ synonymRow: rowOrTip, entries });
    return { kind: 'synonymRow', entryId: id, model };
  }
  return rowOrTip && { kind: 'tip', entryId: id, model: buildTipCard({ tip: rowOrTip }) };
}
