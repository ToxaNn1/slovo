/**
 * Writes the approved rows of a word-depth review file (a Short Definition, an
 * etymology or a Word History per row, drafted for the owner's БУЛО / СТАЛО) through the
 * content write API the admin uses, one `edit` per Word in one batch:
 *
 *   pnpm content word-depth <review.json> --edition <id> [--apply] [--description <text>]
 *
 * Only rows the owner marked `"approved": true` count (ADR 0146). Without
 * `--apply` the command reads each Word and prints what it would write,
 * opening no batch. A field someone changed since the review (it no longer
 * holds `before`) is skipped and printed, as is a Retired Word; a field that
 * already holds the draft is skipped quietly. An Агент's edit is a held draft
 * the owner publishes in the Content queue (ADR 0220).
 */
import { readFileSync } from 'node:fs';

import type { ApiClient } from '@slovo/contracts/api';
import { z } from 'zod';

import { refusalLines } from './api';
import { withoutId } from './input';
import type { Io } from './writes';

export const WORD_DEPTH_FIELDS = ['shortDefinition', 'etymology', 'history'] as const;

export const WordDepthRowSchema = z.object({
  id: z.string().regex(/^w_[a-z0-9]+$/),
  lemma: z.string().min(1),
  field: z.enum(WORD_DEPTH_FIELDS),
  before: z.string().nullable(),
  after: z.string().min(1),
  source: z.string(),
  note: z.string(),
  approved: z.boolean(),
});

export type WordDepthRow = z.infer<typeof WordDepthRowSchema>;

export const WordDepthReviewSchema = z.array(WordDepthRowSchema);

function readReview(
  file: string,
): { ok: true; rows: WordDepthRow[] } | { ok: false; problem: string } {
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    return {
      ok: false,
      problem: `${file}: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
  const parsed = WordDepthReviewSchema.safeParse(json);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return {
      ok: false,
      problem: `${file}: ${first === undefined ? 'not a review' : `${first.path.join('.')}: ${first.message}`}`,
    };
  }
  return { ok: true, rows: parsed.data };
}

/** The approved rows by Word, in file order. */
function byWord(rows: readonly WordDepthRow[]): Map<string, WordDepthRow[]> {
  const words = new Map<string, WordDepthRow[]>();
  for (const row of rows) {
    if (row.approved) words.set(row.id, [...(words.get(row.id) ?? []), row]);
  }
  return words;
}

const quoted = (value: unknown): string => `«${typeof value === 'string' ? value : String(value)}»`;

export async function applyWordDepth(
  api: ApiClient,
  {
    editionId,
    file,
    apply,
    description = 'Глибші картки слів: хвиля 1',
  }: { editionId: string; file: string; apply: boolean; description?: string | undefined },
  io: Io,
): Promise<number> {
  const review = readReview(file);
  if (!review.ok) {
    io.problem(review.problem);
    return 1;
  }
  const words = byWord(review.rows);
  if (words.size === 0) {
    io.print('no approved rows: nothing to do');
    return 0;
  }

  let batchId: string | undefined;
  let written = 0;
  let writtenFields = 0;
  let skipped = 0;
  let refused = 0;
  let toWrite = 0;

  for (const [id, rows] of words) {
    const lemma = rows[0]?.lemma ?? '';
    let current;
    try {
      current = await api.admin.content.record({ editionId, kind: 'word', id });
    } catch (error) {
      for (const line of refusalLines(id, error)) io.problem(line);
      refused += 1;
      continue;
    }
    if (current.retired) {
      io.problem(`${id} ${lemma}: Retired, skipped`);
      skipped += rows.length;
      continue;
    }
    const changes: WordDepthRow[] = [];
    for (const row of rows) {
      const now = current.fields[row.field] ?? null;
      if (now === row.after) {
        io.print(`${id} ${lemma}: ${row.field} already holds the draft, skipped`);
        skipped += 1;
      } else if (now !== row.before) {
        io.problem(
          `${id} ${lemma}: ${row.field} changed since the review, skipped: ${quoted(now)}`,
        );
        skipped += 1;
      } else {
        changes.push(row);
      }
    }
    if (changes.length === 0) continue;

    if (!apply) {
      for (const row of changes)
        io.print(`would edit ${id} ${lemma}: ${row.field} → ${quoted(row.after)}`);
      toWrite += changes.length;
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
    const fields = { ...withoutId(current.fields) };
    for (const row of changes) fields[row.field] = row.after;
    try {
      const answer = await api.admin.content.edit({
        editionId,
        kind: 'word',
        id,
        batchId,
        recordVersion: current.recordVersion,
        fields,
      });
      io.print(
        answer.status === 'held'
          ? `${id} v${String(answer.recordVersion)} held batch ${answer.batchId}: waits for the owner in the Content queue`
          : `${id} v${String(answer.recordVersion)} content v${String(answer.contentVersion)} batch ${answer.batchId}`,
      );
      written += 1;
      writtenFields += changes.length;
    } catch (error) {
      for (const line of refusalLines(id, error)) io.problem(line);
      refused += 1;
    }
  }

  if (!apply) {
    io.print(
      `dry run: ${String(toWrite)} to write, ${String(skipped)} skipped; nothing written (--apply writes)`,
    );
    return refused === 0 ? 0 : 1;
  }
  io.print(
    `written ${String(written)} Words (${String(writtenFields)} fields), ${String(skipped)} skipped, ${String(refused)} refused`,
  );
  return refused === 0 ? 0 : 1;
}
