/**
 * The commands that write through the content write API, one batch per run
 * (ADR 0090), and `check`, which runs the shared content rules on the input
 * locally and sends nothing. Each prints the API's answer: the id, the record
 * version, the content version and the batch, or, for an Агент's write held
 * until the owner publishes it (ADR 0220), that it waits; or what refused it.
 */
import type { ApiClient, ContentSnapshot } from '@slovo/contracts/api';
import { ID_PREFIX, checkWrites, contentSetOf, recordFileOf } from '@slovo/content-rules';
import type { EditionConfig } from '@slovo/contracts';
import { editionDateOf } from '@slovo/server-core';

import { refusalLines, type RecordKind } from './api';
import { readIncoming, readObject, withoutId, type Incoming } from './input';

export interface Io {
  print(line: string): void;
  problem(line: string): void;
}

interface Written {
  readonly status: 'published' | 'held';
  readonly id: string;
  readonly recordVersion: number;
  readonly contentVersion: number;
  readonly batchId: string;
  readonly needsNewRecording?: boolean | undefined;
}

const writtenLine = ({
  status,
  id,
  recordVersion,
  contentVersion,
  batchId,
  needsNewRecording,
}: Written) =>
  status === 'held'
    ? `${id} v${String(recordVersion)} held batch ${batchId}: waits for the owner in the Content queue`
    : `${id} v${String(recordVersion)} content v${String(contentVersion)} batch ${batchId}` +
      (needsNewRecording === true ? ' needs new Recording' : '');

/** Runs a write, printing its answer or its refusal; false when it was refused. */
async function attempt<T>(
  about: string,
  io: Io,
  write: () => Promise<T>,
  line: (answer: T) => string,
): Promise<T | undefined> {
  try {
    const answer = await write();
    io.print(line(answer));
    return answer;
  } catch (error) {
    for (const refusal of refusalLines(about, error)) io.problem(refusal);
    return undefined;
  }
}

/** Opens the run's one batch; undefined, with the refusal printed, when the API refuses it. */
async function openBatch(
  api: ApiClient,
  { editionId, description }: { editionId: string; description?: string | undefined },
  io: Io,
): Promise<string | undefined> {
  try {
    return (
      await api.admin.content.openBatch({
        editionId,
        ...(description === undefined ? {} : { description }),
      })
    ).batchId;
  } catch (error) {
    for (const line of refusalLines('batch', error)) io.problem(line);
    return undefined;
  }
}

/** The record version of the record as the API holds it now. */
async function currentVersion(
  api: ApiClient,
  where: { editionId: string; kind: RecordKind; id: string },
  io: Io,
): Promise<number | undefined> {
  try {
    return (await api.admin.content.record(where)).recordVersion;
  } catch (error) {
    for (const line of refusalLines(where.id, error)) io.problem(line);
    return undefined;
  }
}

/** Creates each record of an array file or a drafts folder; the backend issues the ids. */
export async function add(
  api: ApiClient,
  {
    editionId,
    kind,
    path,
    description,
  }: { editionId: string; kind: RecordKind; path: string; description?: string | undefined },
  io: Io,
): Promise<number> {
  const incoming = readIncoming(path);
  if (!incoming.ok) {
    for (const problem of incoming.problems) io.problem(problem);
    return 1;
  }
  if (incoming.records.length === 0) {
    io.problem(`${path}: no records to add`);
    return 1;
  }
  const batchId = await openBatch(api, { editionId, description }, io);
  if (batchId === undefined) return 1;
  let refused = false;
  for (const { fields, origin } of incoming.records) {
    const written = await attempt(
      origin,
      io,
      () => api.admin.content.create({ editionId, kind, batchId, fields }),
      writtenLine,
    );
    if (written === undefined) refused = true;
  }
  return refused ? 1 : 0;
}

/**
 * Replaces a record's fields with the file's. The file names the record
 * version the edit was made from as `recordVersion`, a whole number; without
 * it the edit is made from the current one.
 */
export async function edit(
  api: ApiClient,
  {
    editionId,
    kind,
    id,
    file,
    description,
  }: {
    editionId: string;
    kind: RecordKind;
    id: string;
    file: string;
    description?: string | undefined;
  },
  io: Io,
): Promise<number> {
  const read = readObject(file);
  if (!read.ok) {
    io.problem(read.problem);
    return 1;
  }
  const { recordVersion: named, ...fields } = read.value;
  if (named !== undefined && !Number.isInteger(named)) {
    io.problem(`${file}: recordVersion is not a whole number`);
    return 1;
  }
  const recordVersion =
    typeof named === 'number' ? named : await currentVersion(api, { editionId, kind, id }, io);
  if (recordVersion === undefined) return 1;
  const batchId = await openBatch(api, { editionId, description }, io);
  if (batchId === undefined) return 1;
  const written = await attempt(
    id,
    io,
    () =>
      api.admin.content.edit({
        editionId,
        kind,
        id,
        batchId,
        recordVersion,
        fields: withoutId(fields),
      }),
    writtenLine,
  );
  return written === undefined ? 1 : 0;
}

/**
 * Retires a record at its current record version: it stays, marked retired.
 * `replacedBy` names the Word that replaces a Retired Word (ADR 0214).
 */
export async function retire(
  api: ApiClient,
  {
    editionId,
    kind,
    id,
    replacedBy,
    description,
  }: {
    editionId: string;
    kind: RecordKind;
    id: string;
    replacedBy?: string | undefined;
    description?: string | undefined;
  },
  io: Io,
): Promise<number> {
  const recordVersion = await currentVersion(api, { editionId, kind, id }, io);
  if (recordVersion === undefined) return 1;
  const batchId = await openBatch(api, { editionId, description }, io);
  if (batchId === undefined) return 1;
  const written = await attempt(
    id,
    io,
    () => api.admin.content.retire({ editionId, kind, id, batchId, recordVersion, replacedBy }),
    writtenLine,
  );
  return written === undefined ? 1 : 0;
}

/** Flags a record for the Content queue with its explanation; the content stays. */
export async function flag(
  api: ApiClient,
  {
    editionId,
    kind,
    id,
    reason,
  }: { editionId: string; kind: RecordKind; id: string; reason: string },
  io: Io,
): Promise<number> {
  const batchId = await openBatch(api, { editionId }, io);
  if (batchId === undefined) return 1;
  const flagged = await attempt(
    id,
    io,
    () => api.admin.content.flag({ editionId, kind, id, batchId, reason }),
    (answer) => `${answer.id} flagged batch ${answer.batchId}`,
  );
  return flagged === undefined ? 1 : 0;
}

/**
 * Checks each record of the input with the shared content rules against
 * the Edition's current content, as a save would be checked, and prints
 * every refusal; nothing is sent.
 */
export async function check(
  api: ApiClient,
  {
    editionId,
    kind,
    path,
    config,
    today,
  }: { editionId: string; kind: RecordKind; path: string; config: EditionConfig; today: Date },
  io: Io,
): Promise<number> {
  const incoming = readIncoming(path);
  if (!incoming.ok) {
    for (const problem of incoming.problems) io.problem(problem);
    return 1;
  }
  let snapshot;
  try {
    snapshot = await api.content.snapshot({ editionId });
  } catch (error) {
    for (const line of refusalLines('snapshot', error)) io.problem(line);
    return 1;
  }
  let refused = 0;
  for (const { origin, refusals } of ruleRefusals({
    config,
    snapshot,
    kind,
    records: incoming.records,
    today,
  })) {
    for (const line of refusals) io.problem(`${origin}: ${line}`);
    if (refusals.length > 0) refused += 1;
  }
  if (refused === 0) io.print(`${String(incoming.records.length)} records pass the content rules`);
  return refused === 0 ? 0 : 1;
}

/**
 * The shared content rules on records against a content snapshot, as `add`
 * would save them, in turn, on the Edition's day: each record's origin with
 * its refusals, one line each, `REFUSED <rule> (<field>): <message>`.
 */
export function ruleRefusals({
  config,
  snapshot,
  kind,
  records,
  today,
}: {
  config: EditionConfig;
  snapshot: ContentSnapshot;
  kind: RecordKind;
  records: readonly Incoming[];
  today: Date;
}): { origin: string; refusals: string[] }[] {
  const set = contentSetOf({
    word: snapshot.words,
    correction: snapshot.corrections,
    idiom: snapshot.idioms,
    synonymRow: snapshot.synonymRows,
    tip: snapshot.tips,
    curatedCollection: snapshot.curatedCollections,
    crosswordDay: snapshot.crosswordDays,
  });
  const taken = new Set(
    [set.words, set.corrections, set.idioms, set.synonymRows, set.tips, set.curatedCollections]
      .flat()
      .map(({ file }) => file),
  );
  let next = 0;
  // A placeholder id no record of the Edition holds for each draft: the backend issues the real one.
  const writes = records.map(({ fields, origin }) => {
    let id: string;
    do id = `${ID_PREFIX[kind]}${(next++).toString(36).padStart(6, '0')}`;
    while (taken.has(recordFileOf(kind, id)));
    return { kind, id, fields, origin };
  });
  const dates = { today, editionDate: editionDateOf(today) };
  return checkWrites(config, set, writes, dates).map(({ write, checked }) => ({
    origin: write.origin,
    refusals: checked.refusals.map(
      ({ rule, field, message }) =>
        `REFUSED ${rule}${field === undefined ? '' : ` (${field})`}: ${message}`,
    ),
  }));
}
