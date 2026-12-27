import { EntryIdSchema, type Entry, type OriginLanguage } from '@slovo/contracts';
import type { SuspectDistractor as NamedDistractor } from '@slovo/contracts/admin-api';
import type { SuspectDistractor } from '@slovo/server-core';

import { labelOf } from '../content/content-write';

/** The live Entries of an Edition by their ids; an id it doesn't have or has retired is left out. */
export type LiveEntries = (editionId: string, ids: readonly string[]) => Promise<readonly Entry[]>;

/** The place of an own Distractor's key, `own-1` to `own-3`, from 0. */
const OWN = /^own-([1-3])$/;

/**
 * The text an Entry stands as an option by. A Word or an Idiom names its
 * Lemma or expression and the Definition its meaning Rounds show (ADR 0211),
 * since `pickAnswered` doesn't say which of the two a Round showed; a
 * Correction stands by its main standard equivalent.
 */
function optionTextOf(entry: Entry): string {
  switch (entry.kind) {
    case 'word':
      return `${entry.lemma} — ${entry.shortDefinition ?? entry.primaryDefinition}`;
    case 'correction':
      return entry.standardEquivalents[0];
    case 'idiom':
      return `${entry.expression} — ${entry.primaryDefinition}`;
    case 'synonymRow':
      return entry.dominant.text;
    case 'tip':
      return entry.title;
  }
}

/** The asked Entry's own Distractor at a place, from 0: a Correction's or a Tip's wrong answer. */
function ownDistractorOf(asked: Entry | undefined, at: number): string | undefined {
  if (asked?.kind === 'correction') return asked.distractors?.[at];
  if (asked?.kind === 'tip') return asked.gameQuestion.wrongAnswers[at];
  return undefined;
}

/**
 * The Distractors with the Entry asked and the option named from the live
 * content of their Edition: an option's key is an Entry's id, `own-1` to
 * `own-3` for the asked Entry's own Distractors, or an origin language's code
 * (ticket #2617). Only a key of an Entry id's shape is looked up; what the
 * content doesn't have stays unnamed.
 */
export async function namedDistractors(
  distractors: readonly SuspectDistractor[],
  {
    liveEntries,
    originLanguages,
  }: {
    readonly liveEntries: LiveEntries;
    /** The origin languages of each Edition served, by its id. */
    readonly originLanguages: ReadonlyMap<string, readonly OriginLanguage[]>;
  },
): Promise<NamedDistractor[]> {
  const idsOf = new Map<string, Set<string>>();
  for (const { editionId, entryId, option } of distractors) {
    const ids = idsOf.get(editionId) ?? new Set<string>();
    for (const id of [entryId, option]) if (EntryIdSchema.safeParse(id).success) ids.add(id);
    idsOf.set(editionId, ids);
  }
  const live = new Map(
    await Promise.all(
      [...idsOf].map(
        async ([editionId, ids]) =>
          [
            editionId,
            new Map((await liveEntries(editionId, [...ids])).map((entry) => [entry.id, entry])),
          ] as const,
      ),
    ),
  );
  return distractors.map((distractor) => {
    const entries = live.get(distractor.editionId);
    const asked = entries?.get(distractor.entryId);
    const own = OWN.exec(distractor.option)?.[1];
    const fromEntry = entries?.get(distractor.option);
    const language = originLanguages
      .get(distractor.editionId)
      ?.find(({ code }) => code === distractor.option);
    const optionText =
      own !== undefined
        ? ownDistractorOf(asked, Number(own) - 1)
        : fromEntry !== undefined
          ? optionTextOf(fromEntry)
          : language?.name;
    return {
      ...distractor,
      entryKind: asked?.kind ?? null,
      entryLabel: asked === undefined ? null : labelOf(asked.kind, asked),
      optionText: optionText ?? null,
    };
  });
}
