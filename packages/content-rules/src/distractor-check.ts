import type { AuthoredRecord } from './parse-record';

/** What the check of an Entry's wrong options read, by kind (ADR 0232). */
function checkedTextOf(record: AuthoredRecord): unknown {
  switch (record.kind) {
    case 'word': {
      const { lemma, partOfSpeech, primaryDefinition, shortDefinition, extraDefinitions } =
        record.entry;
      return [lemma, partOfSpeech, primaryDefinition, shortDefinition, extraDefinitions];
    }
    case 'idiom': {
      const { expression, primaryDefinition, extraDefinitions } = record.entry;
      return [expression, primaryDefinition, extraDefinitions];
    }
    case 'correction': {
      const { nonStandardForm, standardEquivalents, examplePair } = record.entry;
      return [nonStandardForm, standardEquivalents, examplePair];
    }
    default:
      return undefined;
  }
}

/** JSON with every object's keys in order, so two values compare whatever order they were saved in. */
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_, inner: unknown) =>
    inner !== null && typeof inner === 'object' && !Array.isArray(inner)
      ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => a.localeCompare(b)))
      : inner,
  );

const checkedOnOf = (record: AuthoredRecord): string | undefined =>
  record.kind === 'word' || record.kind === 'idiom' || record.kind === 'correction'
    ? record.entry.distractorsCheckedOn
    : undefined;

/**
 * The written record, without the day its wrong options were checked when
 * the write keeps the saved day yet changes what that check read: the
 * Lemma or expression, a Definition, a part of speech, a Correction's forms
 * or its sentences (ADR 0232). A write that brings a day of its own, a new
 * check, keeps it.
 */
export function withDistractorCheckKept(
  saved: AuthoredRecord | undefined,
  written: AuthoredRecord,
): AuthoredRecord {
  const day = checkedOnOf(written);
  if (saved === undefined || day === undefined || checkedOnOf(saved) !== day) return written;
  if (canonical(checkedTextOf(saved)) === canonical(checkedTextOf(written))) return written;
  switch (written.kind) {
    case 'word': {
      const { distractorsCheckedOn: _, ...entry } = written.entry;
      return { ...written, entry };
    }
    case 'idiom': {
      const { distractorsCheckedOn: _, ...entry } = written.entry;
      return { ...written, entry };
    }
    case 'correction': {
      const { distractorsCheckedOn: _, ...entry } = written.entry;
      return { ...written, entry };
    }
    default:
      return written;
  }
}
