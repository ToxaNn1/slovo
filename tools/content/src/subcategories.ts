/**
 * Sets the Subcategory of many Words (ADR 0239) from a JSON file
 * `{ "<word id>": "<subcategory id>" }`, through the content write API the
 * admin uses, one `edit` per Word in one batch:
 *
 *   pnpm content subcategories <file.json> --edition <id> [--apply] [--description <text>]
 *
 * Without `--apply` the command reads each Word and prints what it would
 * write, opening no batch. A Subcategory that is not of the Category the Word
 * is in now is refused here and never sent; a Retired Word is skipped, and so
 * is, quietly, a Word already in its Subcategory. An Агент's edit is a held
 * draft the owner publishes in the Content queue (ADR 0220).
 */
import { readFileSync } from 'node:fs';

import type { EditionConfig } from '@slovo/contracts';
import type { ApiClient } from '@slovo/contracts/api';
import { z } from 'zod';

import { refusalLines } from './api';
import { withoutId } from './input';
import { writtenLine, type Io } from './writes';

const SubcategoriesFileSchema = z.record(z.string().regex(/^w_[a-z0-9]+$/), z.string().min(1));

/** The file's Words with their Subcategories, in file order. */
function readFile(
  file: string,
): { ok: true; words: [string, string][] } | { ok: false; problem: string } {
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

  for (const [id, subcategoryId] of read.words) {
    let current;
    try {
      current = await api.admin.content.record({ editionId, kind: 'word', id });
    } catch (error) {
      for (const line of refusalLines(id, error)) io.problem(line);
      refused += 1;
      continue;
    }
    const { lemma, categoryId, subcategoryId: before } = current.fields;
    const about = `${id} ${String(lemma)}`;
    if (current.retired) {
      io.problem(`${about}: Retired, skipped`);
      skipped += 1;
      continue;
    }
    const category = config.categories.find((each) => each.id === categoryId);
    if (category?.subcategories?.some((each) => each.id === subcategoryId) !== true) {
      io.problem(`${about}: "${subcategoryId}" is not of its Category "${String(categoryId)}"`);
      refused += 1;
      continue;
    }
    if (before === subcategoryId) {
      skipped += 1;
      continue;
    }
    if (!apply) {
      const from = typeof before === 'string' ? `${before} → ` : '';
      io.print(`would edit ${about}: ${category.id}, ${from}${subcategoryId}`);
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
        fields: { ...withoutId(current.fields), subcategoryId },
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
