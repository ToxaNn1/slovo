/**
 * Sets the Subcategory of many Words (ADR 0239) from a JSON file, through the
 * content write API the admin uses, one `edit` per Word in one batch. Each
 * Word id of the file has either the Subcategory of the Category it stays in,
 * `"<subcategory id>"`, or a move to another Category,
 * `{ "from": "<category id>", "category": "<category id>", "subcategory": "<subcategory id>" | null }`:
 *
 *   pnpm content subcategories <file.json> --edition <id> [--apply] [--description <text>]
 *
 * Without `--apply` the command reads each Word and prints what it would
 * write, opening no batch. Refused here and never sent: a Subcategory that is
 * not of the Word's Category, and a move of a Word that has left the Category
 * it is moved from. A Retired Word is skipped, and so is, quietly, a Word
 * already in its place. An Агент's edit is a held
 * draft the owner publishes in the Content queue (ADR 0220).
 */
import { readFileSync } from 'node:fs';

import type { EditionConfig } from '@slovo/contracts';
import type { ApiClient } from '@slovo/contracts/api';
import { z } from 'zod';

import { refusalLines } from './api';
import { withoutId } from './input';
import { writtenLine, type Io } from './writes';

const IdSchema = z.string().min(1);

/** A Subcategory of the Category the Word stays in, or a move to another Category. */
const PlaceSchema = z.union([
  IdSchema,
  z.strictObject({ from: IdSchema, category: IdSchema, subcategory: IdSchema.nullable() }),
]);
type Place = z.infer<typeof PlaceSchema>;

const SubcategoriesFileSchema = z.record(z.string().regex(/^w_[a-z0-9]+$/), PlaceSchema);

/** The file's Words with their places, in file order. */
function readFile(
  file: string,
): { ok: true; words: [string, Place][] } | { ok: false; problem: string } {
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    return {
      ok: false,
      problem: `${file}: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
  const parsed = SubcategoriesFileSchema.safeParse(json);
  if (!parsed.success) return { ok: false, problem: `${file}: ${z.prettifyError(parsed.error)}` };
  return { ok: true, words: Object.entries(parsed.data) };
}

/** A Category with its Subcategory, as a line names them. */
const shelf = (categoryId: string, subcategoryId: string | undefined) =>
  subcategoryId === undefined ? categoryId : `${categoryId}, ${subcategoryId}`;

/** Why the Word, in the Category `now`, can't go to its place, or nothing when it can. */
function placeProblem(config: EditionConfig, now: string, place: Place): string | undefined {
  const { from, category, subcategory } =
    typeof place === 'string' ? { from: now, category: now, subcategory: place } : place;
  if (now !== from && now !== category) return `is in "${now}" now, not in "${from}"`;
  const target = config.categories.find(({ id }) => id === category);
  if (target === undefined) return `"${category}" is no Category of the Edition`;
  if (subcategory === null || target.subcategories?.some(({ id }) => id === subcategory) === true) {
    return undefined;
  }
  return `"${subcategory}" is not of its Category "${category}"`;
}

export async function setSubcategories(
  api: ApiClient,
  {
    editionId,
    file,
    config,
    apply,
    description = 'Підкатегорії слів',
  }: {
    editionId: string;
    file: string;
    config: EditionConfig;
    apply: boolean;
    description?: string | undefined;
  },
  io: Io,
): Promise<number> {
  const read = readFile(file);
  if (!read.ok) {
    io.problem(read.problem);
    return 1;
  }

  let batchId: string | undefined;
  let written = 0;
  let skipped = 0;
  let refused = 0;

  for (const [id, place] of read.words) {
    let current;
    try {
      current = await api.admin.content.record({ editionId, kind: 'word', id });
    } catch (error) {
      for (const line of refusalLines(id, error)) io.problem(line);
      refused += 1;
      continue;
    }
    const { subcategoryId: before, ...fields } = withoutId(current.fields);
    const now = String(fields['categoryId']);
    const about = `${id} ${String(fields['lemma'])}`;
    if (current.retired) {
      io.problem(`${about}: Retired, skipped`);
      skipped += 1;
      continue;
    }
    const problem = placeProblem(config, now, place);
    if (problem !== undefined) {
      io.problem(`${about}: ${problem}`);
      refused += 1;
      continue;
    }
    const categoryId = typeof place === 'string' ? now : place.category;
    const subcategoryId = typeof place === 'string' ? place : (place.subcategory ?? undefined);
    if (now === categoryId && before === subcategoryId) {
      skipped += 1;
      continue;
    }
    if (!apply) {
      const was = typeof before === 'string' ? before : undefined;
      io.print(
        now === categoryId
          ? `would edit ${about}: ${now}, ${was === undefined ? '' : `${was} → `}${subcategoryId ?? 'none'}`
          : `would move ${about}: ${shelf(now, was)} → ${shelf(categoryId, subcategoryId)}`,
      );
      written += 1;
      continue;
    }
    if (batchId === undefined) {
      try {
        batchId = (await api.admin.content.openBatch({ editionId, description })).batchId;
      } catch (error) {
        for (const line of refusalLines('batch', error)) io.problem(line);
        return 1;
      }
    }
    try {
      const answer = await api.admin.content.edit({
        editionId,
        kind: 'word',
        id,
        batchId,
        recordVersion: current.recordVersion,
        fields: {
          ...fields,
          categoryId,
          ...(subcategoryId === undefined ? {} : { subcategoryId }),
        },
      });
      io.print(writtenLine(answer));
      written += 1;
    } catch (error) {
      for (const line of refusalLines(id, error)) io.problem(line);
      refused += 1;
    }
  }

  const counts = `${String(skipped)} skipped, ${String(refused)} refused`;
  io.print(
    apply
      ? `written ${String(written)} Words, ${counts}`
      : `dry run: ${String(written)} to write, ${counts}; nothing written (--apply writes)`,
  );
  return refused === 0 ? 0 : 1;
}
