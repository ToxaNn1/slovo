import {
  buildEntryCard,
  buildWordCard,
  createEntries,
  createTextComparison,
  EVERYTHING_IN,
  type Entries,
} from '@slovo/core/testing';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { DatabaseSync } from 'node:sqlite';

import { afterEach, describe, expect, it } from 'vitest';

import { CorrectionSchema, WordSchema } from '@slovo/contracts';
import { ContentSnapshotSchema, type ContentSnapshot } from '@slovo/contracts/api';

import {
  buildFromBackend,
  buildFromSnapshot,
  formatBuildError,
  formatContentReport,
  missedTargets as missedTargetsOf,
  openLanguagePack,
  readEditionWithSnapshot,
  SnapshotUnreachableError,
  type BuildError,
} from './index';
import { parseRecord } from '@slovo/content-rules';
import { z } from 'zod';

import type { SnapshotBuildResult } from './build';
import { editionFiles } from './edition-folder';
import { fixtureDir, fixtureFile, fontWith } from './test-support';

const workDirs: string[] = [];

function workDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'slovo-pack-'));
  workDirs.push(dir);
  return dir;
}

const packPath = () => join(workDir(), 'language-pack.db');

/** A writable copy of a fixture Edition, for tests that need a variation of it. */
function copyFixture(name: string): string {
  const editionDir = join(workDir(), 'edition');
  cpSync(fixtureDir(name), editionDir, { recursive: true });
  return editionDir;
}

type Json = Record<string, unknown>;

const JsonSchema = z.record(z.string(), z.unknown());

/** The kinds of records a snapshot holds, each with the key of its list. */
const RECORD_LISTS = {
  word: 'words',
  correction: 'corrections',
  idiom: 'idioms',
  synonymRow: 'synonymRows',
  tip: 'tips',
  curatedCollection: 'curatedCollections',
} as const;

const ListedKindSchema = z.enum([
  'word',
  'correction',
  'idiom',
  'synonymRow',
  'tip',
  'curatedCollection',
]);

type ListedKind = keyof typeof RECORD_LISTS;

/** Where a fixture Edition keeps its records: the snapshot the backend would serve. */
const snapshotPath = (editionDir: string) => join(editionDir, 'seed-snapshot.json');

/** The file a snapshot record's errors name. */
const fileOf = (kind: ListedKind, id: string) => `snapshot:${kind}/${id}`;

function readJson(path: string): Json {
  return JsonSchema.parse(JSON.parse(readFileSync(path, 'utf8')));
}

function editJson(editionDir: string, file: string, edit: (json: Json) => Json): void {
  const path = join(editionDir, file);
  writeFileSync(path, JSON.stringify(edit(readJson(path))));
}

/** The records of one kind in a fixture's snapshot, as written. */
function recordsOf(snapshot: Json, kind: ListedKind): Json[] {
  return z.array(JsonSchema).parse(snapshot[RECORD_LISTS[kind]] ?? []);
}

/** Rewrites the records of a fixture's snapshot, kind by kind. */
function editRecords(editionDir: string, edit: (kind: ListedKind, records: Json[]) => Json[]) {
  editJson(editionDir, 'seed-snapshot.json', (snapshot) => {
    const edited = { ...snapshot };
    for (const kind of ListedKindSchema.options) {
      edited[RECORD_LISTS[kind]] = edit(kind, recordsOf(snapshot, kind));
    }
    return edited;
  });
}

/** The record with the given id in a fixture's snapshot. */
function recordJson(editionDir: string, id: string): Json {
  const snapshot = readJson(snapshotPath(editionDir));
  const found = ListedKindSchema.options
    .flatMap((kind) => recordsOf(snapshot, kind))
    .find((record) => record['id'] === id);
  if (found === undefined) throw new Error(`No record ${id}`);
  return found;
}

/** Edits the record with the given id in a fixture's snapshot. */
function editRecord(editionDir: string, id: string, edit: (json: Json) => Json): void {
  editRecords(editionDir, (_kind, records) =>
    records.map((record) => (record['id'] === id ? edit(record) : record)),
  );
}

/** Edits every Word of a fixture's snapshot. */
function editWords(editionDir: string, edit: (json: Json) => Json): void {
  editRecords(editionDir, (kind, records) => (kind === 'word' ? records.map(edit) : records));
}

/** Adds records of a kind to a fixture's snapshot. */
function addRecords(editionDir: string, kind: ListedKind, ...added: Json[]): void {
  editRecords(editionDir, (each, records) => (each === kind ? [...records, ...added] : records));
}

/**
 * The snapshot of a fixture Edition, each record parsed by its kind's schema
 * as the backend parses a record where it enters, and the refusals of the
 * records their schema refuses, which the snapshot leaves out.
 */
function readRecords(editionDir: string): { snapshot: ContentSnapshot; refusals: BuildError[] } {
  const raw = readJson(snapshotPath(editionDir));
  const refusals: BuildError[] = [];
  const kept: Json = {};
  for (const kind of ListedKindSchema.options) {
    kept[RECORD_LISTS[kind]] = recordsOf(raw, kind).filter((record) => {
      const id = typeof record['id'] === 'string' ? record['id'] : '?';
      const parsed = parseRecord(kind, fileOf(kind, id), record);
      if (!parsed.ok) refusals.push(...parsed.refusals);
      return parsed.ok;
    });
  }
  return { snapshot: ContentSnapshotSchema.parse({ ...raw, ...kept }), refusals };
}

/**
 * Builds a fixture Edition from its folder and its snapshot. A record its
 * schema refuses fails the build with the content rules' errors of the rest.
 */
function build({
  editionDir,
  outFile,
  today = new Date(),
}: {
  editionDir: string;
  outFile: string;
  today?: Date;
}): SnapshotBuildResult {
  const { snapshot, refusals } = readRecords(editionDir);
  if (refusals.length === 0) return buildFromSnapshot({ editionDir, snapshot, outFile, today });
  const { errors } = readEditionWithSnapshot(editionDir, snapshot, { today });
  return { ok: false, errors: [...refusals, ...errors] };
}

/** Checks a fixture Edition as the build does and writes nothing. */
function check(editionDir: string, today = new Date()): readonly BuildError[] {
  const { snapshot, refusals } = readRecords(editionDir);
  return [...refusals, ...readEditionWithSnapshot(editionDir, snapshot, { today }).errors];
}

async function readBack(outFile: string) {
  const pack = openLanguagePack(outFile);
  try {
    return { metadata: await pack.metadata(), ids: await pack.listIds('word') };
  } finally {
    pack.close();
  }
}

/** Reads the pack through the Core's Entries, with every Feature Switch on. */
async function withEntries<T>(outFile: string, use: (entries: Entries) => Promise<T>): Promise<T> {
  const pack = openLanguagePack(outFile);
  try {
    return await use(
      createEntries({
        content: pack,
        edition: { isFeatureEnabled: () => true },
        comparison: createTextComparison({
          languageTraits: { sortLocale: 'uk' },
          searchLetters: {},
        }),
        choices: EVERYTHING_IN,
      }),
    );
  } finally {
    pack.close();
  }
}

/** The ids of the live Corrections linked to the Word with the given id. */
async function linkedIds(entries: Entries, id: string): Promise<string[]> {
  const word = await entries.get(id);
  if (word?.kind !== 'word') throw new Error(`No Word ${id}`);
  return (await entries.linkedCorrections(word)).map((correction) => correction.id);
}

/** Adds a stress trap, a wrong-stress Correction, to a copy of the valid fixture. */
function addStressTrap(editionDir: string): void {
  addRecords(editionDir, 'correction', {
    id: 'c_fx0005',
    nonStandardForm: 'ката\u0301лог',
    correctionType: 'wrongStress',
    standardEquivalents: ['катало\u0301г'],
    explanation: 'Тестове пояснення.',
    examplePair: { nonStandard: 'Я шукаю ката\u0301лог.', standard: '**Я шукаю катало\u0301г**.' },
    categoryId: 'shop',
    sources: [{ title: 'Тестове джерело' }],
  });
}

function buildErrors(editionDir: string, today = new Date()): readonly BuildError[] {
  const outFile = packPath();
  const result = build({ editionDir, outFile, today });
  expect(existsSync(outFile)).toBe(false);
  return result.ok ? [] : result.errors;
}

afterEach(() => {
  for (const dir of workDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** The snapshot fixture: the valid fixture's records at content version 7, one Correction retired, one Word needing a new Recording. */
function snapshotFixture(): ContentSnapshot {
  return ContentSnapshotSchema.parse(
    JSON.parse(readFileSync(fixtureFile('snapshot.json'), 'utf8')),
  );
}

/** The ids of the Words the pack marks as needing a new Recording. */
function needingNewRecording(outFile: string): string[] {
  const db = new DatabaseSync(outFile, { readOnly: true });
  try {
    return db
      .prepare('SELECT id FROM words WHERE needs_new_recording = 1 ORDER BY id')
      .all()
      .map((row) => String(row['id']));
  } finally {
    db.close();
  }
}

describe('buildFromSnapshot', () => {
  it("writes the snapshot's records at its content version, retired flags and «needs new recording» kept", async () => {
    const snapshot = snapshotFixture();
    const outFile = packPath();

    const result = buildFromSnapshot({ editionDir: fixtureDir('valid'), snapshot, outFile });

    expect(result).toMatchObject({
      ok: true,
      metadata: { editionId: 'fixture', contentVersion: 7 },
    });
    expect((await readBack(outFile)).metadata).toMatchObject({ contentVersion: 7 });
    await withEntries(outFile, async (entries) => {
      for (const record of [...snapshot.words, ...snapshot.corrections, ...snapshot.idioms]) {
        expect(await entries.get(record.id)).toEqual(record);
      }
      expect(await entries.get('c_fx0003')).toMatchObject({ retired: true });
      expect((await entries.eligible()).words).toEqual(['w_fx0002', 'w_fx0003']);
    });
    expect(needingNewRecording(outFile)).toEqual(['w_fx0002']);
  });

  it('gives the Starter Media of the snapshot: its live Words of the default Mix in the default voice', () => {
    const snapshot = snapshotFixture();

    const result = buildFromSnapshot({
      editionDir: fixtureDir('valid'),
      snapshot,
      outFile: packPath(),
    });

    if (!result.ok) throw new Error(result.errors.map(formatBuildError).join('\n'));
    expect(result.starterMedia).toMatchObject({ voice: 'anna', sampleWordId: 'w_fx0001' });
    expect(result.starterMedia.wordIds).toEqual(
      snapshot.words.filter((word) => !word.retired).map((word) => word.id),
    );
  });

  it('refuses a snapshot record that breaks a rule, naming it, and writes no pack', () => {
    const snapshot = snapshotFixture();
    const outFile = packPath();
    const words = snapshot.words.map((word) =>
      word.id === 'w_fx0003' ? { ...word, categoryId: 'nowhere' } : word,
    );

    const result = buildFromSnapshot({
      editionDir: fixtureDir('valid'),
      snapshot: { ...snapshot, words },
      outFile,
    });

    expect(result.ok).toBe(false);
    expect(result.ok ? [] : result.errors).toContainEqual(
      expect.objectContaining({ entryId: 'w_fx0003', field: 'categoryId' }),
    );
    expect(existsSync(outFile)).toBe(false);
  });

  it("refuses a snapshot of another Edition than the folder's", () => {
    const outFile = packPath();

    const result = buildFromSnapshot({
      editionDir: fixtureDir('valid'),
      snapshot: { ...snapshotFixture(), editionId: 'uk' },
      outFile,
    });

    expect(result.ok).toBe(false);
    expect(existsSync(outFile)).toBe(false);
  });
});

describe('buildFromBackend', () => {
  it('fails with a named error and writes no pack when the snapshot URL is unreachable', async () => {
    const outFile = packPath();

    const build = buildFromBackend({
      editionDir: fixtureDir('valid'),
      apiUrl: 'http://127.0.0.1:9',
      outFile,
    });

    await expect(build).rejects.toBeInstanceOf(SnapshotUnreachableError);
    await expect(build).rejects.toThrow('http://127.0.0.1:9');
    expect(existsSync(outFile)).toBe(false);
  });
});

describe('the build of a fixture Edition from its snapshot', () => {
  it('compiles a valid Edition so the Core returns its Words', async () => {
    const outFile = packPath();

    const result = build({ editionDir: fixtureDir('valid'), outFile });

    expect(result.ok).toBe(true);
    await withEntries(outFile, async (entries) => {
      expect(await entries.get('w_fx0002')).toEqual({
        kind: 'word',
        id: 'w_fx0002',
        lemma: 'балакучий',
        stress: [5],
        partOfSpeech: 'adjective',
        primaryDefinition: 'Який любить багато говорити.',
        extraDefinitions: [],
        examples: [],
        synonyms: [],
        antonyms: [],
        registers: [],
        categoryId: 'speech',
        rarity: 3,
        sources: [{ title: 'Тестове джерело' }],
        correctionIds: ['c_fx0002'],
        outOfGame: false,
        retired: false,
      });
      expect((await entries.eligible()).words[0]).toBe('w_fx0002');
    });
  });

  it('round-trips a full Correction: every field written to the pack comes back from the Core', async () => {
    const outFile = packPath();
    const authored = recordJson(fixtureDir('valid'), 'c_fx0001');
    // The fixture must fill every Correction field, so a new field can't skip the pack. But the
    // day its Distractors were checked: it steers the next check only, so the pack never carries
    // it (ADR 0232).
    expect(Object.keys(authored).toSorted()).toEqual(
      Object.keys(CorrectionSchema.shape)
        .filter((field) => field !== 'distractorsCheckedOn')
        .toSorted(),
    );

    build({ editionDir: fixtureDir('valid'), outFile });

    await withEntries(outFile, async (entries) => {
      expect(await entries.get('c_fx0001')).toEqual(authored);
    });
  });

  it('returns a Correction with its standard equivalents, the main one first', async () => {
    const outFile = packPath();

    build({ editionDir: fixtureDir('valid'), outFile });

    await withEntries(outFile, async (entries) => {
      expect(await entries.get('c_fx0002')).toEqual({
        kind: 'correction',
        id: 'c_fx0002',
        nonStandardForm: 'разговорчивий',
        correctionType: 'russianism',
        standardEquivalents: ['балакучий', 'говіркий'],
        explanation: 'Тестове пояснення.',
        examplePair: {
          nonStandard: 'Який він разговорчивий!',
          standard: '**Який він балакучий**!',
        },
        categoryId: 'work',
        sources: [{ title: 'Тестове джерело' }],
        literaryUses: [],
        retired: false,
      });
      expect(await entries.get('c_missing')).toBeUndefined();
    });
  });

  it('reaches the Corrections a Word links', async () => {
    const outFile = packPath();

    build({ editionDir: fixtureDir('valid'), outFile });

    await withEntries(outFile, async (entries) => {
      expect(await linkedIds(entries, 'w_fx0002')).toEqual(['c_fx0002']);
      expect(await linkedIds(entries, 'w_fx0003')).toEqual(['c_fx0001']);
    });
  });

  it('keeps the links of a Retired Word', async () => {
    const outFile = packPath();

    build({ editionDir: fixtureDir('valid'), outFile });

    await withEntries(outFile, async (entries) => {
      expect(await linkedIds(entries, 'w_fx0001')).toEqual(['c_fx0003']);
    });
  });

  it('keeps a Retired Correction reachable by id, but out of the Corrections linked to a Word and out of the counts', async () => {
    const editionDir = copyFixture('valid');
    editRecord(editionDir, 'c_fx0002', (correction) => ({
      ...correction,
      retired: true,
    }));
    const outFile = packPath();

    const result = build({ editionDir, outFile });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.report).toMatchObject({ corrections: 3, retiredCorrections: 1 });
    expect(formatContentReport(result.report)).toMatch(
      /Corrections:\s+3 \(1 Retired Correction left out\)/,
    );
    await withEntries(outFile, async (entries) => {
      expect(await entries.get('c_fx0002')).toMatchObject({ retired: true });
      expect(await linkedIds(entries, 'w_fx0002')).toEqual([]);
    });
  });

  it('lists the ids of the live Corrections in a stable order, leaving a Retired Correction out', async () => {
    const editionDir = copyFixture('valid');
    editRecord(editionDir, 'c_fx0002', (correction) => ({
      ...correction,
      retired: true,
    }));
    const outFile = packPath();
    build({ editionDir, outFile });

    const pack = openLanguagePack(outFile);
    try {
      expect(await pack.listIds('correction')).toEqual(['c_fx0001', 'c_fx0003', 'c_fx0004']);
    } finally {
      pack.close();
    }
  });

  it('round-trips a full Word: every field written to the pack comes back from the Core', async () => {
    const outFile = packPath();
    const authored = recordJson(fixtureDir('valid'), 'w_fx0001');
    // The fixture must fill every Word field, so a new field can't skip the pack.
    // But the Short Definition: only a Word whose primary Definition is over 80 characters has
    // one, the fixture's is short, and `apply-patch.test.ts` round-trips it through the same rows.
    // And the Word that replaces it: only a Retired Word names one, the fixture's Word is live,
    // and `apply-patch.test.ts` round-trips it too. And the aspect: only a verb has one, the
    // fixture's Word is a noun, and `apply-patch.test.ts` round-trips it too. And the Distractor
    // pool: it names 6 other Words, more than the fixture has, and `apply-patch.test.ts`
    // round-trips it too. And the day its wrong options were checked: it steers the next check
    // only, so the pack never carries it (ADR 0232). And the Subcategory: the fixture's
    // Categories have none, and `apply-patch.test.ts` round-trips it (ADR 0239).
    expect(Object.keys(authored).toSorted()).toEqual(
      Object.keys(WordSchema.shape)
        .filter(
          (field) =>
            ![
              'shortDefinition',
              'replacedBy',
              'aspect',
              'distractorIds',
              'distractorsCheckedOn',
              'subcategoryId',
            ].includes(field),
        )
        .toSorted(),
    );

    build({ editionDir: fixtureDir('valid'), outFile });

    await withEntries(outFile, async (entries) => {
      expect(await entries.get('w_fx0001')).toEqual(authored);
    });
  });

  it('round-trips a Word with two valid Stresses', async () => {
    const outFile = packPath();

    build({ editionDir: fixtureDir('valid'), outFile });

    await withEntries(outFile, async (entries) => {
      expect(await entries.get('w_fx0003')).toMatchObject({
        lemma: 'завжди',
        stress: [1, 5],
      });
    });
  });

  it('round-trips a plural-only noun', async () => {
    const editionDir = copyFixture('valid');
    const pluralOnly = {
      kind: 'word',
      id: 'w_fx0004',
      lemma: 'ножиці',
      stress: [1],
      partOfSpeech: 'noun',
      gender: 'plural-only',
      primaryDefinition: 'Знаряддя для різання з двох лез.',
      categoryId: 'speech',
      rarity: 1,
      sources: [{ title: 'Тестове джерело' }],
    };
    addRecords(editionDir, 'word', pluralOnly);
    const outFile = packPath();

    expect(build({ editionDir, outFile }).ok).toBe(true);
    await withEntries(outFile, async (entries) => {
      expect(await entries.get('w_fx0004')).toMatchObject(pluralOnly);
    });
  });

  it('keeps a Retired Word reachable by id but out of the eligible Words', async () => {
    const outFile = packPath();

    build({ editionDir: fixtureDir('valid'), outFile });

    expect((await readBack(outFile)).ids).toEqual(['w_fx0002', 'w_fx0003']);
    await withEntries(outFile, async (entries) => {
      expect(await entries.get('w_fx0001')).toMatchObject({ retired: true });
      expect((await entries.eligible()).words).toEqual(['w_fx0002', 'w_fx0003']);
    });
  });

  it('fails on an invalid Word with an error naming the Entry id and field', () => {
    const errors = buildErrors(fixtureDir('invalid-word'));

    expect(errors).toEqual([
      expect.objectContaining({ entryId: 'w_fx0002', field: 'partOfSpeech' }),
    ]);
    expect(errors.map(formatBuildError)).toEqual([expect.stringMatching(/w_fx0002.*partOfSpeech/)]);
  });

  describe('rejects broken Entries, naming the Entry id and the field', () => {
    const errors = () => buildErrors(fixtureDir('invalid-entries'));

    it.each([
      ['a duplicate id', 'w_fx1001', 'id', /duplicate.*snapshot:word\/w_fx1001/i],
      [
        'a Word that repeats the Lemma and primary Definition of another Word',
        'w_fx1015',
        'primaryDefinition',
        /same lemma and primary definition as w_fx1014/i,
      ],
      ['a Lemma that is not in Unicode NFC', 'w_fx1016', 'lemma', /NFC/],
      ['a Stress mark written into the Lemma', 'w_fx1017', 'lemma', /combining mark U\+0301/i],
      [
        'a Lemma with a letter outside the alphabet',
        'w_fx1018',
        'lemma',
        /"i" \(U\+0069\) is not a letter of the alphabet/i,
      ],
      ['an unknown Category', 'w_fx1002', 'categoryId', /unknown category.*space/i],
      ['a missing Stress in a Stress-marking Edition', 'w_fx1003', 'stress', /required/i],
      ['a Stress position out of range', 'w_fx1004', 'stress.0', /out of range/i],
      ['a Stress position on a consonant', 'w_fx1005', 'stress.0', /not a vowel/i],
      ['Stress positions out of order', 'w_fx1011', 'stress', /ascending/i],
      ['a rarity outside 1–5', 'w_fx1006', 'rarity', /5/],
      ['a rarity that is not a whole number', 'w_fx1020', 'rarity', /whole number from 1 to 5/i],
      ['an unknown field', 'w_fx1019', 'lemmma', /unknown field/i],
      ['a missing primary Definition', 'w_fx1007', 'primaryDefinition', /expected string/i],
      ['a noun without gender', 'w_fx1008', 'gender', /required for a noun/i],
      ['a gender on a non-noun', 'w_fx1012', 'gender', /only nouns/i],
      ['a Word without sources', 'w_fx1009', 'sources', /1/],
      ['an id without the Word prefix', 'word-10', 'id', /w_/],
      ['a repeated register label', 'w_fx1013', 'registers', /repeat/i],
      [
        'a region on a Word without the dialectal register label',
        'w_fx1024',
        'region',
        /only a dialect word/i,
      ],
      [
        'a link to a Correction that does not exist',
        'w_fx1014',
        'correctionIds.1',
        /unknown correction.*c_fx9999/i,
      ],
    ])('%s', (_rule, entryId, field, message) => {
      expect(errors()).toContainEqual(
        expect.objectContaining({
          file: fileOf('word', entryId),
          entryId,
          field,
          message: expect.stringMatching(message) as string,
        }),
      );
    });

    it.each([
      ['a Correction without standard equivalents', 'c_fx1001', 'standardEquivalents', /1/],
      ['an unknown Correction Type', 'c_fx1002', 'correctionType', /russianism/],
      ['repeated standard equivalents', 'c_fx1003', 'standardEquivalents', /repeat/i],
      ['an id without the Correction prefix', 'correction-4', 'id', /c_/],
      [
        'a wrong-stress Correction whose non-standard form has no Stress mark',
        'c_fx1010',
        'nonStandardForm',
        /required.*stress mark/i,
      ],
      [
        'a wrong-stress Correction whose standard equivalent has no Stress mark',
        'c_fx1006',
        'standardEquivalents.0',
        /required.*stress mark/i,
      ],
      ['a Stress mark after a consonant', 'c_fx1007', 'nonStandardForm', /"т", not a vowel/i],
      [
        'a wrong-stress Correction whose forms differ in more than their Stress',
        'c_fx1008',
        'standardEquivalents.0',
        /only in .*stress/i,
      ],
      [
        'a Stress mark in a Correction of another type',
        'c_fx1009',
        'nonStandardForm',
        /only a wrong-stress correction/i,
      ],
      ['a Correction without a Category', 'c_fx1011', 'categoryId', /string/],
      [
        "a Correction in a Category of Words, not one of the Corrections' Categories",
        'c_fx1012',
        'categoryId',
        /unknown category "speech"/i,
      ],
    ])('%s', (_rule, entryId, field, message) => {
      expect(errors()).toContainEqual(
        expect.objectContaining({
          file: fileOf('correction', entryId),
          entryId,
          field,
          message: expect.stringMatching(message) as string,
        }),
      );
    });

    it.each([
      ['an expression that is not in Unicode NFC', 'i_fx1001', 'expression', /NFC/],
      [
        'an expression with a letter outside the alphabet',
        'i_fx1002',
        'expression',
        /"i" \(U\+0069\) is not a letter/,
      ],
      [
        'an expression with a capital letter outside the alphabet',
        'i_fx1003',
        'expression',
        /"T" \(U\+0054\) is not a letter/,
      ],
      ['a place name without an etymology', 'i_fx1004', 'etymology', /required for a place name/i],
      [
        'an Idiom that repeats the expression of another, in another case',
        'i_fx1006',
        'expression',
        /same expression as i_fx1005/i,
      ],
    ])('%s', (_rule, entryId, field, message) => {
      expect(errors()).toContainEqual(
        expect.objectContaining({
          file: fileOf('idiom', entryId),
          entryId,
          field,
          message: expect.stringMatching(message) as string,
        }),
      );
    });

    it('reports nothing but those errors', () => {
      // The surzhyk Correction with a Stress mark fails for its form and its example.
      expect(errors()).toHaveLength(38);
    });
  });

  it('requires the vowels of an Edition that marks Stress', () => {
    const editionDir = copyFixture('valid');
    editJson(editionDir, 'edition.json', (config) => ({
      ...config,
      languageTraits: { ...(config['languageTraits'] as Json), stress: { marked: true } },
    }));

    expect(buildErrors(editionDir)).toEqual([
      expect.objectContaining({
        file: 'edition.json',
        field: 'languageTraits.stress.vowels',
      }),
    ]);
  });

  it('builds Words without Stress in an Edition that does not mark Stress', async () => {
    const editionDir = copyFixture('valid');
    editJson(editionDir, 'edition.json', (config) => ({
      ...config,
      languageTraits: {
        ...(config['languageTraits'] as Json),
        stress: { marked: false },
      },
    }));
    editWords(editionDir, (word) => ({ ...word, stress: undefined }));
    const outFile = packPath();

    expect(build({ editionDir, outFile }).ok).toBe(true);
    await withEntries(outFile, async (entries) => {
      expect(await entries.get('w_fx0003')).toMatchObject({ stress: [] });
    });
  });

  it('rejects a wrong-stress Correction in an Edition that does not mark Stress', () => {
    const editionDir = copyFixture('valid');
    editJson(editionDir, 'edition.json', (config) => ({
      ...config,
      languageTraits: {
        ...(config['languageTraits'] as Json),
        stress: { marked: false },
      },
    }));
    editWords(editionDir, (word) => ({ ...word, stress: undefined }));
    addStressTrap(editionDir);

    expect(buildErrors(editionDir)).toEqual([
      expect.objectContaining({
        file: fileOf('correction', 'c_fx0005'),
        entryId: 'c_fx0005',
        field: 'correctionType',
        message: expect.stringMatching(/does not mark stress/i) as string,
      }),
    ]);
  });

  it('builds a wrong-stress Correction whose texts keep their Stress marks', async () => {
    const editionDir = copyFixture('valid');
    addStressTrap(editionDir);
    const outFile = packPath();

    expect(build({ editionDir, outFile }).ok).toBe(true);
    await withEntries(outFile, async (entries) => {
      expect(await entries.get('c_fx0005')).toMatchObject({
        correctionType: 'wrongStress',
        nonStandardForm: 'ката\u0301лог',
        standardEquivalents: ['катало\u0301г'],
        examplePair: {
          nonStandard: 'Я шукаю ката\u0301лог.',
          standard: '**Я шукаю катало\u0301г**.',
        },
      });
    });
  });

  it("names a Correction's source on its card by its short name, and one without by its title", async () => {
    const editionDir = copyFixture('valid');
    editRecord(editionDir, 'c_fx0001', (correction) => ({
      ...correction,
      sources: [
        {
          title: 'Тестове джерело: повна назва з посиланням на сторінку',
          shortName: 'Тестове джерело',
          url: 'https://example.org/vsihda',
        },
        { title: 'Друге тестове джерело' },
      ],
    }));
    const outFile = packPath();

    expect(build({ editionDir, outFile }).ok).toBe(true);
    const card = await withEntries(outFile, async (entries) => {
      const correction = await entries.get('c_fx0001');
      if (correction === undefined) throw new Error('No Correction c_fx0001');
      return buildEntryCard(entries, correction);
    });
    expect(card.kind === 'correction' && card.model.sourceNames).toEqual([
      'Тестове джерело',
      'Друге тестове джерело',
    ]);
  });

  it('rejects Stress in an Edition that does not mark Stress', () => {
    const editionDir = copyFixture('valid');
    editJson(editionDir, 'edition.json', (config) => ({
      ...config,
      languageTraits: {
        ...(config['languageTraits'] as Json),
        stress: { marked: false },
      },
    }));

    expect(buildErrors(editionDir)).toEqual(
      ['w_fx0001', 'w_fx0002', 'w_fx0003'].map((entryId) => ({
        file: fileOf('word', entryId),
        entryId,
        field: 'stress',
        message: expect.stringMatching(/does not mark stress/i) as string,
        rule: 'marks-stress',
      })),
    );
  });

  it('rejects a Correction id already used by another Correction', () => {
    const editionDir = copyFixture('valid');
    const copy = recordJson(editionDir, 'c_fx0002');
    addRecords(editionDir, 'correction', copy);

    expect(buildErrors(editionDir)).toEqual([
      expect.objectContaining({
        file: fileOf('correction', 'c_fx0002'),
        entryId: 'c_fx0002',
        field: 'id',
        message: expect.stringMatching(/duplicate.*snapshot:correction\/c_fx0002/i) as string,
      }),
    ]);
  });

  it('builds a Lemma with a capital letter, its Stress on a capital vowel', async () => {
    const editionDir = copyFixture('valid');
    editRecord(editionDir, 'w_fx0003', (word) => ({
      ...word,
      lemma: 'Аврора',
      stress: [0, 3],
    }));
    const outFile = packPath();

    const result = build({ editionDir, outFile });

    expect(result.ok ? [] : result.errors).toEqual([]);
    await withEntries(outFile, async (entries) => {
      expect(await entries.get('w_fx0003')).toMatchObject({ lemma: 'Аврора' });
    });
  });

  it('accepts in a Lemma only the punctuation the Edition allows', () => {
    const editionDir = copyFixture('valid');
    editRecord(editionDir, 'w_fx0002', (word) => ({
      ...word,
      lemma: "п'ятий-десятий",
      stress: [2],
    }));
    const result = build({ editionDir, outFile: packPath() });
    expect(result.ok ? [] : result.errors).toEqual([]);

    editJson(editionDir, 'edition.json', (config) => ({
      ...config,
      languageTraits: { ...(config['languageTraits'] as Json), lemmaPunctuation: "'" },
    }));
    expect(buildErrors(editionDir)).toEqual([
      expect.objectContaining({
        file: fileOf('word', 'w_fx0002'),
        entryId: 'w_fx0002',
        field: 'lemma',
        message: expect.stringMatching(/"-" \(U\+002D\) is not a letter/) as string,
      }),
    ]);
  });

  it('refuses a word that mixes scripts, such as a Latin "i" in a Cyrillic word or between two', () => {
    const editionDir = copyFixture('valid');
    editRecord(editionDir, 'w_fx0002', (word) => ({
      ...word,
      primaryDefinition: 'Будь-що, сказане вiд себе.',
      examples: [{ text: 'Він сказав це вголос.' }, { text: 'Свiчка Iскри, луки i мечі.' }],
    }));

    expect(buildErrors(editionDir)).toEqual([
      expect.objectContaining({
        file: fileOf('word', 'w_fx0002'),
        entryId: 'w_fx0002',
        field: 'primaryDefinition',
        message:
          'The word "вiд" mixes Cyrillic and Latin letters ("i" U+0069): write each word in one script',
      }),
      expect.objectContaining({
        file: fileOf('word', 'w_fx0002'),
        entryId: 'w_fx0002',
        field: 'examples.1.text',
        message:
          'The word "Свiчка" mixes Cyrillic and Latin letters ("i" U+0069): write each word in one script',
      }),
      expect.objectContaining({
        file: fileOf('word', 'w_fx0002'),
        entryId: 'w_fx0002',
        field: 'examples.1.text',
        message:
          'The word "Iскри" mixes Cyrillic and Latin letters ("I" U+0049): write each word in one script',
      }),
      expect.objectContaining({
        file: fileOf('word', 'w_fx0002'),
        entryId: 'w_fx0002',
        field: 'examples.1.text',
        message:
          'The word "i" stands in Latin between Cyrillic words ("i" U+0069): write each word in one script',
      }),
    ]);
  });

  it('builds an etymology that quotes forms of other languages in their scholarly spelling', () => {
    const editionDir = copyFixture('valid');
    editRecord(editionDir, 'w_fx0002', (word) => ({
      ...word,
      etymology: 'Від псл. *světъ, пор. лит. šviesà, нім. Welt; суфікс -t- і звук b.',
    }));

    const result = build({ editionDir, outFile: packPath() });
    expect(result.ok ? [] : result.errors).toEqual([]);
  });

  it('builds an Idiom that takes over the expression of a Retired Idiom', () => {
    const editionDir = copyFixture('valid');
    const idiom = recordJson(editionDir, 'i_fx0001');
    editRecord(editionDir, 'i_fx0001', (retired) => ({
      ...retired,
      retired: true,
    }));
    addRecords(editionDir, 'idiom', { ...idiom, id: 'i_fx0003', expression: 'Бити байдики' });

    const result = build({ editionDir, outFile: packPath() });
    expect(result.ok ? [] : result.errors).toEqual([]);
  });

  it('builds a proverb, an Idiom of Idiom Type proverb, and reads it back', async () => {
    const editionDir = copyFixture('valid');
    const proverb = {
      id: 'i_fx0003',
      expression: 'хто рано встає, тому Бог дає',
      idiomType: 'proverb',
      primaryDefinition: 'Тестове значення: хто починає працю вчасно, тому щастить.',
      sources: [{ title: 'Тестове джерело' }],
    };
    addRecords(editionDir, 'idiom', proverb);
    const outFile = packPath();

    const result = build({ editionDir, outFile });

    expect(result.ok ? [] : result.errors).toEqual([]);
    expect(await withEntries(outFile, (entries) => entries.get('i_fx0003'))).toEqual({
      ...proverb,
      kind: 'idiom',
      extraDefinitions: [],
      examples: [],
      outOfGame: false,
      retired: false,
    });
  });

  describe('Tips', () => {
    /** A Tip with every field, the optional ones included. */
    const fullTip = {
      id: 't_fx0001',
      title: 'Котра година?',
      nonStandardForm: 'Скільки час?',
      standardForm: 'Котра година?',
      explanation: 'Тестове пояснення: про час питають порядковим числівником.',
      example: { text: 'Перепрошую, котра година?', author: 'Тестовий автор' },
      exceptions: {
        explanation: 'Тестове пояснення винятків: так кажуть у сталих зворотах.',
        words: ['о котрій', 'котрогодини', 'пів на третю'],
      },
      sources: [
        {
          title: 'Тестове джерело: повна назва з посиланням на сторінку',
          shortName: 'Тестове джерело',
          url: 'https://example.com/tips',
        },
      ],
      gameQuestion: {
        prompt: 'Як правильно спитати про час?',
        rightAnswer: 'Котра година?',
        wrongAnswers: ['Скільки час?', 'Скільки годин?', 'Який час?'],
      },
    };

    function withTips(tips: Json[]): string {
      const editionDir = copyFixture('valid');
      addRecords(editionDir, 'tip', ...tips);
      return editionDir;
    }

    async function readTips(outFile: string, ids: string[]) {
      const pack = openLanguagePack(outFile);
      try {
        return await pack.getEntries(ids);
      } finally {
        pack.close();
      }
    }

    it('builds a Tip and reads it back with every field, in pack format 14', async () => {
      const editionDir = withTips([fullTip]);
      const outFile = packPath();

      const result = build({ editionDir, outFile });

      expect(result.ok ? [] : result.errors).toEqual([]);
      expect(result).toMatchObject({ ok: true, metadata: { packFormat: 14 } });
      expect(await readTips(outFile, ['t_fx0001'])).toEqual([
        { ...fullTip, kind: 'tip', retired: false },
      ]);
    });

    it('reads back a Retired Tip with no non-standard form and no example', async () => {
      const plainTip = {
        id: 't_fx0002',
        title: 'Кличний відмінок у звертанні',
        standardForm: 'пане Андрію',
        explanation: 'Тестове пояснення: у звертанні вживаємо кличний відмінок.',
        sources: [{ title: 'Тестове джерело' }],
        gameQuestion: {
          prompt: 'Як звернутися до Андрія?',
          rightAnswer: 'пане Андрію',
          wrongAnswers: ['пан Андрій', 'пане Андрій', 'пан Андрію'],
        },
        retired: true,
      };
      const outFile = packPath();

      build({ editionDir: withTips([plainTip]), outFile });

      expect(await readTips(outFile, ['t_fx0002'])).toEqual([{ ...plainTip, kind: 'tip' }]);
    });

    it('lists the ids of the live Tips, leaving a Retired one out', async () => {
      const outFile = packPath();
      const retired = { ...fullTip, id: 't_fx0002', retired: true };

      build({ editionDir: withTips([fullTip, retired]), outFile });

      const pack = openLanguagePack(outFile);
      try {
        expect(await pack.listIds('tip')).toEqual(['t_fx0001']);
      } finally {
        pack.close();
      }
    });

    it('keeps Tips out of the Entries the screens are given', async () => {
      const outFile = packPath();

      build({ editionDir: withTips([fullTip]), outFile });

      expect(await withEntries(outFile, (entries) => entries.get('t_fx0001'))).toBeUndefined();
    });

    describe('refuses a bad Tip and says why', () => {
      const { gameQuestion } = fullTip;
      const withQuestion = (question: Json) => ({ ...fullTip, gameQuestion: question });
      const { gameQuestion: _, ...tipWithoutQuestion } = fullTip;

      /** The build's refusals for the Tip, which is added to the snapshot. */
      function refusals(tip: Json) {
        const editionDir = copyFixture('valid');
        addRecords(editionDir, 'tip', tip);
        const result = build({ editionDir, outFile: packPath() });
        return result.ok ? [] : result.errors;
      }

      it.each<[string, Json, string, RegExp]>([
        [
          'an explanation over 300 characters',
          { ...fullTip, explanation: 'п'.repeat(301) },
          'explanation',
          /at most 300|<=300/i,
        ],
        ['no Game question', tipWithoutQuestion, 'gameQuestion', /expected object/i],
        [
          'a Game question without a right answer',
          withQuestion({ prompt: gameQuestion.prompt, wrongAnswers: gameQuestion.wrongAnswers }),
          'gameQuestion.rightAnswer',
          /expected string/i,
        ],
        [
          'a Game question with two wrong answers',
          withQuestion({ ...gameQuestion, wrongAnswers: gameQuestion.wrongAnswers.slice(0, 2) }),
          'gameQuestion.wrongAnswers',
          /3/,
        ],
        [
          'a Game question with four wrong answers',
          withQuestion({
            ...gameQuestion,
            wrongAnswers: [...gameQuestion.wrongAnswers, 'Яка година?'],
          }),
          'gameQuestion.wrongAnswers',
          /3/,
        ],
        [
          'a wrong answer that repeats the right one',
          withQuestion({
            ...gameQuestion,
            wrongAnswers: ['Скільки час?', 'Котра година?', 'Який час?'],
          }),
          'gameQuestion.wrongAnswers.1',
          /same answer as rightAnswer:/i,
        ],
        [
          'two wrong answers that are the same',
          withQuestion({
            ...gameQuestion,
            wrongAnswers: ['Скільки час?', 'Який час?', 'Скільки час?'],
          }),
          'gameQuestion.wrongAnswers.2',
          /same answer as wrongAnswers\.0:/i,
        ],
        ['no source', { ...fullTip, sources: [] }, 'sources', /at least 1|>=1/i],
      ])('%s', (_rule, tip, field, message) => {
        expect(refusals(tip)).toContainEqual(
          expect.objectContaining({
            file: fileOf('tip', 't_fx0001'),
            entryId: 't_fx0001',
            field,
            message: expect.stringMatching(message) as string,
          }),
        );
      });

      it('compares answers in lower case', () => {
        const tip = withQuestion({
          ...gameQuestion,
          wrongAnswers: ['Скільки час?', 'Скільки годин?', 'котра година?'],
        });

        expect(refusals(tip)).toContainEqual(
          expect.objectContaining({
            file: fileOf('tip', 't_fx0001'),
            entryId: 't_fx0001',
            field: 'gameQuestion.wrongAnswers.2',
            message: expect.stringMatching(/same answer as rightAnswer:/i) as string,
          }),
        );
      });
    });
  });

  describe('Synonym Rows', () => {
    /** A Synonym Row with every field, its dominant and one member linking a Word. */
    const fullRow = {
      id: 'r_fx0001',
      dominant: { text: 'говорити', stress: [5], wordId: 'w_fx0002' },
      meaning: 'Тестове значення: висловлювати думки словами.',
      members: [
        { text: 'балакати', stress: [3], wordId: 'w_fx0002', shadeNote: 'розмовне' },
        { text: 'мовити', stress: [1] },
        { text: 'казати', stress: [3], shadeNote: 'нейтральне' },
        { text: 'теревенити', stress: [7] },
        { text: 'гомоніти', stress: [5] },
      ],
      example: { text: 'Вони довго говорили біля хати.', author: 'Тестовий автор' },
      sources: [{ title: 'Тестове джерело', url: 'https://example.com/rows' }],
    };

    function withRows(rows: Json[]): string {
      const editionDir = copyFixture('valid');
      addRecords(editionDir, 'synonymRow', ...rows);
      return editionDir;
    }

    async function readRows(outFile: string, ids: string[]) {
      const pack = openLanguagePack(outFile);
      try {
        return await pack.getEntries(ids);
      } finally {
        pack.close();
      }
    }

    it('builds a Synonym Row and reads it back with every field, in pack format 14', async () => {
      const editionDir = withRows([fullRow]);
      const outFile = packPath();

      const result = build({ editionDir, outFile });

      expect(result.ok ? [] : result.errors).toEqual([]);
      expect(result).toMatchObject({ ok: true, metadata: { packFormat: 14 } });
      expect(await readRows(outFile, ['r_fx0001'])).toEqual([
        { ...fullRow, kind: 'synonymRow', retired: false },
      ]);
    });

    it('reads back a Retired Synonym Row and a row of plain members without notes, example or links', async () => {
      const plainRow = {
        id: 'r_fx0002',
        dominant: { text: 'іти', stress: [0] },
        meaning: 'Тестове значення: рухатися пішки.',
        members: (
          [
            ['простувати', 7],
            ['чимчикувати', 8],
            ['шкандибати', 7],
            ['дибати', 3],
            ['сунути', 1],
          ] as const
        ).map(([text, stressed]) => ({ text, stress: [stressed] })),
        sources: [{ title: 'Тестове джерело' }],
        retired: true,
      };
      const outFile = packPath();

      build({ editionDir: withRows([plainRow]), outFile });

      expect(await readRows(outFile, ['r_fx0002'])).toEqual([{ ...plainRow, kind: 'synonymRow' }]);
    });

    it('drops the link to a Retired Word, keeping the dominant or the member as plain text', async () => {
      const row = {
        ...fullRow,
        dominant: { ...fullRow.dominant, wordId: 'w_fx0001' },
        members: fullRow.members.map((member, place) =>
          place === 1 ? { ...member, wordId: 'w_fx0001' } : member,
        ),
      };
      const outFile = packPath();

      const result = build({ editionDir: withRows([row]), outFile });

      expect(result.ok ? [] : result.errors).toEqual([]);
      expect(await readRows(outFile, ['r_fx0001'])).toEqual([
        {
          ...fullRow,
          kind: 'synonymRow',
          dominant: { text: 'говорити', stress: [5] },
          retired: false,
        },
      ]);
    });

    describe('refuses a bad Synonym Row and says why', () => {
      const member = (place: number) => fullRow.members[place] as Json;
      const withMembers = (members: Json[]) => ({ ...fullRow, members });

      /** The build's refusals for the row, which is added to the snapshot. */
      function refusals(row: Json) {
        const editionDir = copyFixture('valid');
        addRecords(editionDir, 'synonymRow', row);
        const result = build({ editionDir, outFile: packPath() });
        return result.ok ? [] : result.errors;
      }

      it.each<[string, Json, string, RegExp]>([
        [
          'fewer than 5 members',
          withMembers(fullRow.members.slice(0, 4)),
          'members',
          /at least 5|>=5/i,
        ],
        [
          'more than 12 members',
          withMembers(
            Array.from({ length: 13 }, (_, place) => ({
              text: `слово${'а'.repeat(place)}`,
              stress: [2],
            })),
          ),
          'members',
          /at most 12|<=12/i,
        ],
        [
          'two members with the same text',
          withMembers([...fullRow.members.slice(0, 4), { text: 'мовити', stress: [3] }]),
          'members.4.text',
          /same text as members\.1:/i,
        ],
        [
          'a shade note over 60 characters',
          withMembers([{ ...member(0), shadeNote: 'н'.repeat(61) }, ...fullRow.members.slice(1)]),
          'members.0.shadeNote',
          /at most 60|<=60/i,
        ],
        ['no source', { ...fullRow, sources: [] }, 'sources', /at least 1|>=1/i],
        [
          'an unknown Word id on the dominant',
          { ...fullRow, dominant: { ...fullRow.dominant, wordId: 'w_fx9999' } },
          'dominant.wordId',
          /unknown word "w_fx9999"/i,
        ],
        [
          'an unknown Word id on a member',
          withMembers([
            member(0),
            { ...member(1), wordId: 'w_fx9999' },
            ...fullRow.members.slice(2),
          ]),
          'members.1.wordId',
          /unknown word "w_fx9999"/i,
        ],
        [
          'Stress on a letter that is not a vowel',
          { ...fullRow, dominant: { ...fullRow.dominant, stress: [0] } },
          'dominant.stress.0',
          /position 0 is "г", not a vowel/i,
        ],
        [
          'Stress out of the range of the text',
          withMembers([...fullRow.members.slice(0, 4), { ...member(4), stress: [8] }]),
          'members.4.stress.0',
          /position 8 is out of range for the 8-letter text/i,
        ],
      ])('%s', (_rule, row, field, message) => {
        expect(refusals(row)).toContainEqual(
          expect.objectContaining({
            file: fileOf('synonymRow', 'r_fx0001'),
            entryId: 'r_fx0001',
            field,
            message: expect.stringMatching(message) as string,
          }),
        );
      });

      it('compares member texts in lower case', () => {
        const row = withMembers([...fullRow.members.slice(0, 4), { text: 'Казати', stress: [3] }]);

        expect(refusals(row)).toContainEqual(
          expect.objectContaining({
            file: fileOf('synonymRow', 'r_fx0001'),
            entryId: 'r_fx0001',
            field: 'members.4.text',
            message: expect.stringMatching(/same text as members\.2:/i) as string,
          }),
        );
      });
    });

    it('lists the ids of the live Synonym Rows, leaving a Retired one out', async () => {
      const outFile = packPath();
      const retired = { ...fullRow, id: 'r_fx0002', retired: true };

      build({ editionDir: withRows([fullRow, retired]), outFile });

      const pack = openLanguagePack(outFile);
      try {
        expect(await pack.listIds('synonymRow')).toEqual(['r_fx0001']);
      } finally {
        pack.close();
      }
    });

    it('keeps Synonym Rows out of the Entries the screens are given', async () => {
      const outFile = packPath();

      build({ editionDir: withRows([fullRow]), outFile });

      expect(await withEntries(outFile, (entries) => entries.get('r_fx0001'))).toBeUndefined();
    });
  });

  it("allows in an expression only the Edition's expression punctuation besides a Lemma's", () => {
    const editionDir = copyFixture('valid');
    editRecord(editionDir, 'i_fx0001', (idiom) => ({
      ...idiom,
      expression: 'бити байдики — ледарювати, гаяти час',
    }));
    const result = build({ editionDir, outFile: packPath() });
    expect(result.ok ? [] : result.errors).toEqual([]);

    editJson(editionDir, 'edition.json', (config) => ({
      ...config,
      languageTraits: { ...(config['languageTraits'] as Json), expressionPunctuation: ',' },
    }));
    expect(buildErrors(editionDir)).toEqual([
      expect.objectContaining({
        file: fileOf('idiom', 'i_fx0001'),
        entryId: 'i_fx0001',
        field: 'expression',
        message: expect.stringMatching(/"—" \(U\+2014\) is not a letter/) as string,
      }),
    ]);
  });

  it('builds a paronym, a Correction of Correction Type paronym, and reads it back', async () => {
    const editionDir = copyFixture('valid');
    const paronym = {
      id: 'c_fx0006',
      nonStandardForm: 'ефективна сукня',
      correctionType: 'paronym',
      standardEquivalents: ['ефектна сукня'],
      explanation: 'Тестове пояснення: ефективний дає наслідок, ефектний вражає.',
      examplePair: {
        nonStandard: 'Вона вдягла ефективну сукню.',
        standard: '**Вона вдягла ефектну сукню**.',
      },
      categoryId: 'shop',
      sources: [{ title: 'Тестове джерело' }],
    };
    addRecords(editionDir, 'correction', paronym);
    const outFile = packPath();

    const result = build({ editionDir, outFile });

    expect(result.ok ? [] : result.errors).toEqual([]);
    expect(await withEntries(outFile, (entries) => entries.get('c_fx0006'))).toEqual({
      ...paronym,
      kind: 'correction',
      literaryUses: [],
      retired: false,
    });
  });

  describe('literary uses of a Correction', () => {
    /**
     * A copy of the valid fixture whose Correction c_fx0001 carries the given
     * literary uses, recorded on a day they are all in the public domain.
     */
    function withLiteraryUses(literaryUses: Json[]): string {
      const editionDir = copyFixture('valid');
      editRecord(editionDir, 'c_fx0001', (json) => ({
        ...json,
        literaryUses,
      }));
      return editionDir;
    }

    const use = (authorDeathYear: number): Json => ({
      text: 'Він завжди приходив вчасно.',
      author: 'Тестовий автор',
      work: 'Тестовий твір',
      authorDeathYear,
    });

    it('builds them and reads them back in their order, each with its author and work', async () => {
      const literaryUses = [
        { ...use(1861), workYear: 1840, url: 'https://example.org/work' },
        use(1913),
      ];
      const editionDir = withLiteraryUses(literaryUses);
      const outFile = packPath();

      const result = build({ editionDir, outFile });

      expect(result.ok ? [] : result.errors).toEqual([]);
      const correction = await withEntries(outFile, (entries) => entries.get('c_fx0001'));
      expect(correction?.kind === 'correction' && correction.literaryUses).toEqual(literaryUses);
    });

    it('refuses a text not yet in the public domain: 70 years after the author died, from the next 1 January', () => {
      const editionDir = withLiteraryUses([use(1913), use(1960)]);
      const buildOn = (today: Date) => build({ editionDir, outFile: packPath(), today });

      const refused = buildOn(new Date('2030-12-31T12:00:00Z'));
      expect(refused.ok ? [] : refused.errors).toEqual([
        expect.objectContaining({
          file: fileOf('correction', 'c_fx0001'),
          entryId: 'c_fx0001',
          field: 'literaryUses.1.authorDeathYear',
          message: 'Not in the public domain until 1 January 2031',
        }),
      ]);
      expect(check(editionDir, new Date('2030-12-31T12:00:00Z'))).not.toEqual([]);
      expect(buildOn(new Date('2031-01-01T12:00:00Z')).ok).toBe(true);
    });

    it('judges the public domain by the day in Kyiv, the Edition day, in any host time zone', () => {
      const editionDir = withLiteraryUses([use(1960)]);
      const buildAt = (at: string) =>
        build({ editionDir, outFile: packPath(), today: new Date(at) });

      // 23:30 and 00:30 in Kyiv (UTC+2) on the night of 1 January 2031.
      expect(buildAt('2030-12-31T21:30:00Z').ok).toBe(false);
      expect(buildAt('2030-12-31T22:30:00Z').ok).toBe(true);
    });

    it('refuses more than three on a Correction', () => {
      const editionDir = copyFixture('valid');
      editRecord(editionDir, 'c_fx0001', (json) => ({
        ...json,
        literaryUses: [use(1861), use(1861), use(1861), use(1861)],
      }));

      expect(buildErrors(editionDir)).toContainEqual(
        expect.objectContaining({ entryId: 'c_fx0001', field: 'literaryUses' }),
      );
    });
  });

  it('builds homonyms, and a Word that takes over from a Retired Word', () => {
    const editionDir = copyFixture('valid');
    const write = (word: Json) => {
      addRecords(editionDir, 'word', word);
    };
    const retired = recordJson(editionDir, 'w_fx0001');
    const live = recordJson(editionDir, 'w_fx0002');
    write({ ...retired, id: 'w_fx0004', retired: false, correctionIds: [] });
    write({ ...live, id: 'w_fx0005', primaryDefinition: 'Інше значення.', correctionIds: [] });

    const result = build({ editionDir, outFile: packPath() });
    expect(result.ok ? [] : result.errors).toEqual([]);
  });

  it('reports Words per Category, the rarity histogram and field coverage', () => {
    const result = build({ editionDir: fixtureDir('valid'), outFile: packPath() });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.report).toEqual({
      words: 2,
      retiredWords: 1,
      wordsPerCategory: [
        { categoryId: 'nature', displayName: 'Природа', words: 0 },
        { categoryId: 'speech', displayName: 'Мовлення', words: 2 },
      ],
      rarity: [
        { rarity: 1, words: 1 },
        { rarity: 2, words: 0 },
        { rarity: 3, words: 1 },
        { rarity: 4, words: 0 },
        { rarity: 5, words: 0 },
      ],
      coverage: { examples: 1, synonyms: 1, etymology: 0, stress: 2, region: 0 },
      corrections: 4,
      retiredCorrections: 0,
      correctionsPerType: [
        { correctionType: 'surzhyk', corrections: 1 },
        { correctionType: 'wrongStress', corrections: 0 },
        { correctionType: 'calque', corrections: 0 },
        { correctionType: 'officialese', corrections: 1 },
        { correctionType: 'paronym', corrections: 0 },
        { correctionType: 'russianism', corrections: 2 },
        { correctionType: 'anglicism', corrections: 0 },
      ],
      correctionsPerCategory: [
        { categoryId: 'work', displayName: 'На роботі', corrections: 3 },
        { categoryId: 'shop', displayName: 'У магазині', corrections: 1 },
      ],
      idioms: 2,
      retiredIdioms: 0,
      idiomsPerType: [
        { idiomType: 'idiom', idioms: 1 },
        { idiomType: 'placeName', idioms: 1 },
        { idiomType: 'proverb', idioms: 0 },
      ],
    });
    const printed = formatContentReport(result.report);
    expect(printed).toMatch(/Words:\s+2 \(1 Retired Word left out\)/);
    expect(printed).toMatch(/speech\s.*Мовлення\s+2/);
    expect(printed).toMatch(/rarity 3\s+1/);
    expect(printed).toMatch(/Examples\s+1\/2 \(50%\)/);
    expect(printed).toMatch(/etymology\s+0\/2 \(0%\)/);
    expect(printed).toMatch(/Stress\s+2\/2 \(100%\)/);
    expect(printed).toMatch(/Corrections:\s+4 \(0 Retired Corrections left out\)/);
    expect(printed).toMatch(/russianism\s+2/);
    expect(printed).toMatch(/calque\s+0/);
    expect(printed).toMatch(
      /Corrections per Category:\n\s+work\s+На роботі\s+3\n\s+shop\s+У магазині\s+1/,
    );
    expect(printed).toMatch(/Idioms:\s+2 \(0 Retired Idioms left out\)/);
    expect(printed).toMatch(
      /Idioms per Idiom Type:\n\s+idiom\s+1\n\s+placeName\s+1\n\s+proverb\s+0/,
    );
  });

  it('counts the Words with a region, and gives a dialect Word card its region', async () => {
    const editionDir = copyFixture('valid');
    editRecord(editionDir, 'w_fx0002', (word) => ({
      ...word,
      registers: ['dialectal'],
      region: 'Гуцульщина',
    }));
    const outFile = packPath();

    const result = build({ editionDir, outFile });

    if (!result.ok) throw new Error(result.errors.map(formatBuildError).join('\n'));
    expect(result.report.coverage.region).toBe(1);
    expect(formatContentReport(result.report)).toMatch(/region\s+1\/2 \(50%\)/);
    await withEntries(outFile, async (entries) => {
      const word = await entries.get('w_fx0002');
      if (word?.kind !== 'word') throw new Error('No Word w_fx0002');
      expect(await buildWordCard({ word, entries })).toMatchObject({
        registers: ['dialectal'],
        region: 'Гуцульщина',
      });
    });
  });

  it('builds the history of a Word and gives its Word card the history', async () => {
    const editionDir = copyFixture('valid');
    editRecord(editionDir, 'w_fx0002', (word) => ({
      ...word,
      history: 'Слово вилучили зі словників 1933 року.',
    }));
    const outFile = packPath();

    const result = build({ editionDir, outFile });

    if (!result.ok) throw new Error(result.errors.map(formatBuildError).join('\n'));
    await withEntries(outFile, async (entries) => {
      const word = await entries.get('w_fx0002');
      if (word?.kind !== 'word') throw new Error('No Word w_fx0002');
      expect(word.history).toBe('Слово вилучили зі словників 1933 року.');
      expect((await buildWordCard({ word, entries })).history).toBe(
        'Слово вилучили зі словників 1933 року.',
      );
    });
  });

  describe('the origin of a Word', () => {
    /** A copy of the valid fixture whose Edition also lists Latin and Greek as origin languages. */
    function withOriginLanguages(): string {
      const editionDir = copyFixture('valid');
      editJson(editionDir, 'edition.json', (config) => ({
        ...config,
        originLanguages: [
          ...(config['originLanguages'] as Json[]),
          { code: 'la', name: 'латинська' },
          { code: 'grc', name: 'грецька' },
        ],
      }));
      return editionDir;
    }

    it("builds a Word with an origin from the Edition's list and reads it back, in pack format 14", async () => {
      const editionDir = withOriginLanguages();
      editRecord(editionDir, 'w_fx0002', (word) => ({ ...word, origin: 'la' }));
      const outFile = packPath();

      const result = build({ editionDir, outFile });

      if (!result.ok) throw new Error(result.errors.map(formatBuildError).join('\n'));
      expect(result.metadata.packFormat).toBe(14);
      await withEntries(outFile, async (entries) => {
        const word = await entries.get('w_fx0002');
        const other = await entries.get('w_fx0003');
        if (word?.kind !== 'word' || other?.kind !== 'word') throw new Error('No Words');
        expect(word.origin).toBe('la');
        expect(other).not.toHaveProperty('origin');
      });
    });

    it('refuses an origin code the Edition does not list', () => {
      const editionDir = withOriginLanguages();
      editRecord(editionDir, 'w_fx0002', (word) => ({ ...word, origin: 'fr' }));

      expect(buildErrors(editionDir)).toEqual([
        expect.objectContaining({
          file: fileOf('word', 'w_fx0002'),
          entryId: 'w_fx0002',
          field: 'origin',
          message: expect.stringMatching(/unknown origin language "fr"/i) as string,
        }),
      ]);
    });

    it('refuses an origin that is not a language code', () => {
      const editionDir = withOriginLanguages();
      editRecord(editionDir, 'w_fx0002', (word) => ({
        ...word,
        origin: 'Латина',
      }));

      expect(buildErrors(editionDir)).toEqual([
        expect.objectContaining({ entryId: 'w_fx0002', field: 'origin' }),
      ]);
    });
  });

  it('refuses a Word that carries moods', () => {
    const editionDir = copyFixture('valid');
    editRecord(editionDir, 'w_fx0002', (word) => ({ ...word, moods: ['calm'] }));

    expect(buildErrors(editionDir)).toEqual([
      expect.objectContaining({ entryId: 'w_fx0002', field: 'moods' }),
    ]);
  });

  describe('the Illustration of a Word', () => {
    /** A copy of the valid fixture whose Word w_fx0002 names `name`. */
    function withIllustration(name: string): string {
      const editionDir = copyFixture('valid');
      editRecord(editionDir, 'w_fx0002', (word) => ({
        ...word,
        illustration: name,
      }));
      return editionDir;
    }

    it('builds a Word that names an Illustration and reads the name back, in pack format 14', async () => {
      const editionDir = withIllustration('w_fx0002.png');
      const outFile = packPath();

      const result = build({ editionDir, outFile });

      if (!result.ok) throw new Error(result.errors.map(formatBuildError).join('\n'));
      expect(result.metadata.packFormat).toBe(14);
      await withEntries(outFile, async (entries) => {
        const word = await entries.get('w_fx0002');
        const other = await entries.get('w_fx0003');
        if (word?.kind !== 'word' || other?.kind !== 'word') throw new Error('No Words');
        expect(word.illustration).toBe('w_fx0002.png');
        expect(other).not.toHaveProperty('illustration');
      });
    });

    it.each([
      ['a path', 'birds/w_fx0002.png'],
      ['a hidden file', '.w_fx0002.png'],
      ['an empty name', ''],
    ])('refuses an illustration that is %s, not a file name', (_, illustration) => {
      const editionDir = copyFixture('valid');
      editRecord(editionDir, 'w_fx0002', (word) => ({ ...word, illustration }));

      expect(buildErrors(editionDir)).toEqual([
        expect.objectContaining({ entryId: 'w_fx0002', field: 'illustration' }),
      ]);
    });
  });

  it('refuses a Word without history in a Category that requires it, and builds one with it', () => {
    const editionDir = copyFixture('valid');
    const requireHistoryOf = (categoryId: string) => {
      editJson(editionDir, 'edition.json', (config) => ({
        ...config,
        categoriesRequiringHistory: [categoryId],
      }));
    };

    // The only Word in "nature" carries its history.
    requireHistoryOf('nature');
    expect(build({ editionDir, outFile: packPath() }).ok).toBe(true);

    requireHistoryOf('speech');
    expect(buildErrors(editionDir)).toEqual(
      ['w_fx0002', 'w_fx0003'].map((entryId) => ({
        file: fileOf('word', entryId),
        entryId,
        field: 'history',
        message: expect.stringMatching(/category "speech" requires history/i) as string,
        rule: 'category-history',
      })),
    );
  });

  it('refuses an unknown Category among the Categories that require history', () => {
    const editionDir = copyFixture('valid');
    editJson(editionDir, 'edition.json', (config) => ({
      ...config,
      categoriesRequiringHistory: ['work'],
    }));

    expect(buildErrors(editionDir)).toEqual([
      expect.objectContaining({
        file: 'edition.json',
        field: 'categoriesRequiringHistory.0',
        message: expect.stringMatching(/unknown category id "work"/i) as string,
      }),
    ]);
  });

  describe.each(['categories', 'correctionCategories'])(
    'the tone and description of a Category in %s',
    (list) => {
      const editFirstCategory = (edit: (category: Json) => Json) => {
        const editionDir = copyFixture('valid');
        editJson(editionDir, 'edition.json', (config) => {
          const [first, ...rest] = config[list] as Json[];
          return { ...config, [list]: [edit(first ?? {}), ...rest] };
        });
        return editionDir;
      };

      it.each([
        ['without a tone', 'tone'],
        ['without a description', 'description'],
      ])('refuses a Category %s', (_, field) => {
        const editionDir = editFirstCategory(({ [field]: _dropped, ...category }) => category);

        expect(buildErrors(editionDir)).toEqual([
          expect.objectContaining({ file: 'edition.json', field: `${list}.0.${field}` }),
        ]);
      });

      it('refuses an unknown tone and an empty description', () => {
        expect(buildErrors(editFirstCategory((c) => ({ ...c, tone: 'bright' })))).toEqual([
          expect.objectContaining({ file: 'edition.json', field: `${list}.0.tone` }),
        ]);
        expect(buildErrors(editFirstCategory((c) => ({ ...c, description: '' })))).toEqual([
          expect.objectContaining({ file: 'edition.json', field: `${list}.0.description` }),
        ]);
      });
    },
  );

  it('rounds coverage down in the printed report, so 100% means every Word', () => {
    const result = build({ editionDir: fixtureDir('valid'), outFile: packPath() });
    if (!result.ok) throw new Error(result.errors.map(formatBuildError).join('\n'));

    const printed = formatContentReport({
      ...result.report,
      words: 521,
      coverage: { examples: 519, synonyms: 2, etymology: 0, stress: 521, region: 3 },
    });

    expect(printed).toMatch(/Examples\s+519\/521 \(99%\)/);
    expect(printed).toMatch(/Synonyms\s+2\/521 \(0%\)/);
    expect(printed).toMatch(/Stress\s+521\/521 \(100%\)/);
    expect(printed).toMatch(/region\s+3\/521 \(0%\)/);
  });

  it('yields the same ids, checksum and file when the same content is built twice', async () => {
    const first = packPath();
    const second = packPath();

    build({ editionDir: fixtureDir('valid'), outFile: first });
    build({ editionDir: fixtureDir('valid'), outFile: second });

    const a = await readBack(first);
    const b = await readBack(second);
    expect(a.ids).toEqual(['w_fx0002', 'w_fx0003']);
    expect(b.ids).toEqual(a.ids);
    expect(a.metadata).toEqual({
      editionId: 'fixture',
      contentVersion: 9,
      contentChecksum: expect.stringMatching(/^sha256:[0-9a-f]{64}$/) as string,
      packFormat: 14,
    });
    expect(b.metadata).toEqual(a.metadata);
    expect(readFileSync(second).equals(readFileSync(first))).toBe(true);
  });

  it('records the pack format in the pack and reports it from the build', async () => {
    const outFile = packPath();

    const result = build({ editionDir: fixtureDir('valid'), outFile });

    expect(result).toMatchObject({ ok: true, metadata: { packFormat: 14 } });
    expect((await readBack(outFile)).metadata.packFormat).toBe(14);
  });
});

describe('the sample Word of the voice screen', () => {
  it('refuses a sample Word of the voice screen the Edition does not have', () => {
    const editionDir = copyFixture('valid');
    editJson(editionDir, 'edition.json', (config) => ({
      ...config,
      narratorVoices: {
        ...(config['narratorVoices'] as Record<string, Json>),
        sample: { word: 'w_fx0099', syllables: ['ab'], stressed: 0, caption: 'ab' },
      },
    }));

    expect(buildErrors(editionDir)).toEqual([
      expect.objectContaining({
        file: 'edition.json',
        field: 'narratorVoices.sample.word',
        message: 'No Word w_fx0099 in the Edition',
      }),
    ]);
  });
});

describe('readEditionWithSnapshot', () => {
  it('passes valid content whatever content targets it misses, which block nothing', () => {
    const editionDir = copyFixture('valid');
    editJson(editionDir, 'edition.json', (config) => ({
      ...config,
      contentTargets: { minWords: 900 },
    }));

    expect(check(editionDir)).toEqual([]);
  });

  it('refuses what the build refuses and writes no pack', () => {
    const editionDir = copyFixture('valid');
    editRecord(editionDir, 'w_fx0002', (word) => ({ ...word, rarity: 9 }));

    const errors = check(editionDir);

    expect(errors).toEqual(buildErrors(editionDir));
    expect(errors).toEqual([
      expect.objectContaining({ file: fileOf('word', 'w_fx0002'), field: 'rarity' }),
    ]);
    expect(existsSync(join(editionDir, 'dist'))).toBe(false);
  });
});

describe('the art of each Category', () => {
  const art = (cover = 'tile') => ({
    pictogram: {
      large: {
        kind: 'polygon',
        points: [
          [0, 0],
          [100, 0],
          [50, 100],
        ],
      },
      small: { kind: 'circle', radius: 50 },
    },
    cover,
  });

  /** A copy of the valid fixture whose Decor gives art to the given ids. */
  function withCategoryArt(categories: Record<string, unknown>): string {
    const editionDir = copyFixture('valid');
    mkdirSync(join(editionDir, 'decor'));
    writeFileSync(join(editionDir, 'decor/decor.json'), JSON.stringify({ categories }));
    return editionDir;
  }

  const errorsOf = (editionDir: string) => {
    return check(editionDir);
  };

  it('passes a pictogram and a cover for every Category and Correction Category', () => {
    const editionDir = withCategoryArt({
      nature: art('accent'),
      speech: art('quiet'),
      work: art(),
      shop: art('sunken'),
    });

    expect(errorsOf(editionDir)).toEqual([]);
  });

  it('passes an Edition whose Decor draws no Category art', () => {
    expect(errorsOf(copyFixture('valid'))).toEqual([]);
  });

  it('refuses a Category or Correction Category without art, and art of no Category', () => {
    const editionDir = withCategoryArt({ nature: art(), work: art(), weather: art() });

    expect(errorsOf(editionDir)).toEqual([
      expect.objectContaining({
        file: 'decor/decor.json',
        field: 'categories.speech',
        message: 'No pictogram and cover for the Category speech',
      }),
      expect.objectContaining({
        file: 'decor/decor.json',
        field: 'categories.shop',
        message: 'No pictogram and cover for the Correction Category shop',
      }),
      expect.objectContaining({
        file: 'decor/decor.json',
        field: 'categories.weather',
        message: 'Art for weather, which is no Category or Correction Category of the Edition',
      }),
    ]);
  });

  it('refuses art that is not a pictogram and a cover', () => {
    const editionDir = withCategoryArt({
      nature: art(),
      speech: { pictogram: art().pictogram },
      work: art(),
      shop: art(),
    });

    expect(errorsOf(editionDir)).toEqual([
      expect.objectContaining({ file: 'decor/decor.json', field: 'categories.speech.cover' }),
    ]);
  });
});

describe('the Word of the Day font', () => {
  const letters = 'абвгґдеєжзиіїйклмнопрстуфхцчшщьюя';
  const stressMark = '\u0301';
  const punctuation = "'-";
  const everyCharacter = `${letters}${letters.toLocaleUpperCase('uk')}${punctuation}${stressMark}`;

  /** A copy of the valid fixture whose Word of the Day font is the given file. */
  function withFont(name: string, font?: Buffer): string {
    const editionDir = copyFixture('valid');
    if (font !== undefined) writeFileSync(join(editionDir, 'assets/fonts', name), font);
    editJson(editionDir, 'edition.json', (config) => ({ ...config, wordOfTheDayFont: name }));
    return editionDir;
  }

  const errorsOf = (editionDir: string) => {
    return check(editionDir);
  };

  it('passes a font with every letter of the alphabet, in both cases, the punctuation of a Lemma and the Stress mark', () => {
    expect(errorsOf(withFont('Script.ttf', fontWith(everyCharacter)))).toEqual([]);
  });

  it('refuses a font file the Edition does not bring', () => {
    expect(errorsOf(withFont('Missing.ttf'))).toEqual([
      expect.objectContaining({
        file: 'edition.json',
        field: 'wordOfTheDayFont',
        message: 'No font file Missing.ttf in assets/fonts/',
      }),
    ]);
  });

  it('refuses a file that is not a font', () => {
    expect(errorsOf(withFont('Script.ttf', Buffer.from('not a font')))).toEqual([
      expect.objectContaining({
        file: 'edition.json',
        field: 'wordOfTheDayFont',
        message: 'assets/fonts/Script.ttf is not a TrueType or OpenType font',
      }),
    ]);
  });

  it('refuses a font without «ї», naming the missing letter', () => {
    const font = fontWith(everyCharacter.replace('ї', ''));

    expect(errorsOf(withFont('Script.ttf', font))).toEqual([
      expect.objectContaining({
        file: 'edition.json',
        field: 'wordOfTheDayFont',
        message: 'assets/fonts/Script.ttf has no glyph for ї',
      }),
    ]);
  });

  it('refuses a font without capital letters, naming each', () => {
    const font = fontWith(`${letters}${punctuation}${stressMark}Ґ`);

    expect(errorsOf(withFont('Script.ttf', font))).toEqual([
      expect.objectContaining({
        message: expect.stringMatching(/ has no glyph for А, Б, В, Г, Д, Е, .*, Ю, Я$/) as unknown,
      }),
    ]);
  });

  it("refuses a font without the punctuation a Lemma may hold, such as the apostrophe of «м'ята»", () => {
    const font = fontWith(everyCharacter.replace("'", '').replace('-', ''));

    expect(errorsOf(withFont('Script.ttf', font))).toEqual([
      expect.objectContaining({
        file: 'edition.json',
        field: 'wordOfTheDayFont',
        message: "assets/fonts/Script.ttf has no glyph for ', -",
      }),
    ]);
  });

  it('refuses a font without the Stress mark, naming it', () => {
    const font = fontWith(everyCharacter.replace(stressMark, ''));

    expect(errorsOf(withFont('Script.ttf', font))).toEqual([
      expect.objectContaining({
        file: 'edition.json',
        field: 'wordOfTheDayFont',
        message: 'assets/fonts/Script.ttf has no glyph for the Stress mark (U+0301)',
      }),
    ]);
  });

  it('refuses a font that has no place for the Stress mark on some vowels, naming each', () => {
    const font = fontWith(everyCharacter, { unanchored: 'аЄб' });

    expect(errorsOf(withFont('Script.ttf', font))).toEqual([
      expect.objectContaining({
        file: 'edition.json',
        field: 'wordOfTheDayFont',
        message: 'assets/fonts/Script.ttf sets the Stress mark (U+0301) off а, Є',
      }),
    ]);
  });

  it('refuses a font that sets the Stress mark past the edge of a vowel', () => {
    const font = fontWith(everyCharacter, { misplaced: 'оЮ' });

    expect(errorsOf(withFont('Script.ttf', font))).toEqual([
      expect.objectContaining({
        message: 'assets/fonts/Script.ttf sets the Stress mark (U+0301) off о, Ю',
      }),
    ]);
  });

  it('asks no Stress mark of an Edition that does not mark Stress', () => {
    const font = fontWith(everyCharacter.replace(stressMark, ''), { unanchored: 'а' });
    const editionDir = withFont('Script.ttf', font);
    editJson(editionDir, 'edition.json', (config) => ({
      ...config,
      languageTraits: { ...(config['languageTraits'] as Json), stress: { marked: false } },
    }));

    expect(errorsOf(editionDir).filter(({ file }) => file === 'edition.json')).toEqual([]);
  });
});

describe('the fonts of the word and UI families', () => {
  const letters = 'абвгґдеєжзиіїйклмнопрстуфхцчшщьюя';
  const stressMark = '́';
  const everyCharacter = `${letters}${letters.toLocaleUpperCase('uk')}'-${stressMark}`;

  /** A copy of the valid fixture whose tokens name the Display and Sans families, with these files. */
  function withFamilies(files: Readonly<Record<string, Buffer>>): string {
    const editionDir = copyFixture('valid');
    for (const [name, font] of Object.entries(files)) {
      writeFileSync(join(editionDir, 'assets/fonts', name), font);
    }
    writeFileSync(
      join(editionDir, 'tokens.json'),
      JSON.stringify({ fontFamilies: { word: 'Display', ui: 'Sans' } }),
    );
    return editionDir;
  }

  const familyErrorsOf = (editionDir: string) => {
    return check(editionDir).filter(({ file }) => file === 'tokens.json');
  };

  it('passes when every file of both families sets the alphabet, and the word family the Stress mark', () => {
    const editionDir = withFamilies({
      'Display-Regular.ttf': fontWith(everyCharacter),
      'Display-Black.ttf': fontWith(everyCharacter),
      'Sans-Regular.ttf': fontWith(everyCharacter.replace(stressMark, '')),
    });

    expect(familyErrorsOf(editionDir)).toEqual([]);
  });

  it('refuses a file of the word family without «ї», naming the file and the letter', () => {
    const editionDir = withFamilies({
      'Display-Regular.ttf': fontWith(everyCharacter),
      'Display-Black.ttf': fontWith(everyCharacter.replace('ї', '')),
      'Sans-Regular.ttf': fontWith(everyCharacter),
    });

    expect(familyErrorsOf(editionDir)).toEqual([
      expect.objectContaining({
        file: 'tokens.json',
        field: 'fontFamilies.word',
        message: 'assets/fonts/Display-Black.ttf has no glyph for ї',
      }),
    ]);
  });

  it('refuses a word family without the Stress mark', () => {
    const editionDir = withFamilies({
      'Display-Regular.ttf': fontWith(everyCharacter.replace(stressMark, '')),
      'Sans-Regular.ttf': fontWith(everyCharacter),
    });

    expect(familyErrorsOf(editionDir)).toEqual([
      expect.objectContaining({
        file: 'tokens.json',
        field: 'fontFamilies.word',
        message: 'assets/fonts/Display-Regular.ttf has no glyph for the Stress mark (U+0301)',
      }),
    ]);
  });

  it('refuses a family the Edition brings no file of', () => {
    const editionDir = withFamilies({ 'Display-Regular.ttf': fontWith(everyCharacter) });

    expect(familyErrorsOf(editionDir)).toEqual([
      expect.objectContaining({
        file: 'tokens.json',
        field: 'fontFamilies.ui',
        message: 'No font file of the family Sans in assets/fonts/',
      }),
    ]);
  });

  it('asks no place for the Stress mark of the UI family, which sets no Lemma', () => {
    const editionDir = withFamilies({
      'Display-Regular.ttf': fontWith(everyCharacter, { misplaced: 'а' }),
      'Sans-Regular.ttf': fontWith(everyCharacter, { misplaced: 'а' }),
    });

    expect(familyErrorsOf(editionDir)).toEqual([
      expect.objectContaining({
        field: 'fontFamilies.word',
        message: 'assets/fonts/Display-Regular.ttf sets the Stress mark (U+0301) off а',
      }),
    ]);
  });

  /** A copy of the valid fixture with one Word Font besides the default, drawn by these files. */
  function withWordFont(
    faces: Readonly<Record<'word' | 'ui', readonly string[]>>,
    files: Readonly<Record<string, Buffer>>,
  ): string {
    const editionDir = withFamilies({
      'Display-Regular.ttf': fontWith(everyCharacter),
      'Sans-Regular.ttf': fontWith(everyCharacter),
    });
    mkdirSync(join(editionDir, 'assets/word-fonts'));
    for (const [name, font] of Object.entries(files)) {
      writeFileSync(join(editionDir, 'assets/word-fonts', name), font);
    }
    const face = (families: readonly string[]) => ({
      files: families.map((family, index) => ({ weight: index === 0 ? '400' : '700', family })),
      trackingScale: 1,
    });
    editJson(editionDir, 'tokens.json', (tokens) => ({
      ...tokens,
      wordFonts: [
        { id: 'poster' },
        { id: 'book', faces: { word: face(faces.word), ui: face(faces.ui) } },
      ],
    }));
    return editionDir;
  }

  it('refuses a Feed Background without its photo or its preview', () => {
    const editionDir = withWordFont({ word: [], ui: [] }, {});
    mkdirSync(join(editionDir, 'assets/feed-backgrounds/previews'), { recursive: true });
    for (const file of ['osin.jpg', 'previews/osin.jpg', 'zyma.jpg'])
      writeFileSync(join(editionDir, 'assets/feed-backgrounds', file), '');
    editJson(editionDir, 'tokens.json', (tokens) => ({
      ...tokens,
      wordFonts: undefined,
      feedBackgrounds: ['osin', 'zyma', 'hory'].map((id) => ({ id, author: 'A', brightest: 0.5 })),
    }));

    expect(familyErrorsOf(editionDir).map(({ field, message }) => [field, message])).toEqual([
      ['feedBackgrounds.1', 'No photo previews/zyma.jpg in assets/feed-backgrounds/'],
      ['feedBackgrounds.2', 'No photo hory.jpg in assets/feed-backgrounds/'],
      ['feedBackgrounds.2', 'No photo previews/hory.jpg in assets/feed-backgrounds/'],
    ]);
  });

  it('refuses a Feed Music without its file or with one too heavy', () => {
    const editionDir = withWordFont({ word: [], ui: [] }, {});
    const folder = join(editionDir, 'assets/feed-music');
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'tysha.m4a'), '');
    writeFileSync(join(folder, 'richka.m4a'), Buffer.alloc(2_000_001));
    editJson(editionDir, 'tokens.json', (tokens) => ({
      ...tokens,
      wordFonts: undefined,
      feedMusic: {
        pieces: ['tysha', 'richka', 'lis'].map((id) => ({ id, title: 'T', author: 'A' })),
        source: 'https://music.test/',
        licence: 'https://licence.test/',
      },
    }));

    expect(familyErrorsOf(editionDir).map(({ field, message }) => [field, message])).toEqual([
      ['feedMusic.pieces.1', 'richka.m4a is over 2000000 bytes'],
      ['feedMusic.pieces.2', 'No music lis.m4a in assets/feed-music/'],
    ]);
  });

  it('checks every file of both faces of a Word Font', () => {
    const editionDir = withWordFont(
      { word: ['Book-Bold', 'Book-Black'], ui: ['BookText-Regular', 'BookText-Bold'] },
      {
        'Book-Bold.ttf': fontWith(everyCharacter),
        'Book-Black.ttf': fontWith(everyCharacter.replace('ї', '')),
        'BookText-Regular.ttf': fontWith(everyCharacter, { misplaced: 'у' }),
      },
    );

    expect(familyErrorsOf(editionDir)).toEqual([
      expect.objectContaining({
        field: 'wordFonts.1.faces.word',
        message: 'assets/word-fonts/Book-Black.ttf has no glyph for ї',
      }),
      expect.objectContaining({
        field: 'wordFonts.1.faces.ui',
        message: 'assets/word-fonts/BookText-Regular.ttf sets the Stress mark (U+0301) off у',
      }),
      expect.objectContaining({
        field: 'wordFonts.1.faces.ui',
        message: 'No font file BookText-Bold.ttf in assets/word-fonts/',
      }),
    ]);
  });

  it('refuses Onest as a Word Font: it has no place for the Stress mark on а, о, у, є and і', () => {
    const onest = readFileSync(
      fileURLToPath(new URL('../../../editions/uk/assets/fonts/Onest-Bold.ttf', import.meta.url)),
    );
    const editionDir = withWordFont(
      { word: ['Onest-Bold'], ui: ['Onest-Bold'] },
      { 'Onest-Bold.ttf': onest },
    );
    const message =
      'assets/word-fonts/Onest-Bold.ttf sets the Stress mark (U+0301) off а, А, є, Є, і, о, О, у';

    expect(familyErrorsOf(editionDir)).toEqual([
      expect.objectContaining({ field: 'wordFonts.1.faces.word', message }),
      expect.objectContaining({ field: 'wordFonts.1.faces.ui', message }),
    ]);
  });

  it('passes the UA Edition with the files of its families, of every Word Font, Feed Background and Feed Music', () => {
    const uk = fileURLToPath(new URL('../../../editions/uk', import.meta.url));
    const editionDir = copyFixture('valid');
    const files = [
      'assets/fonts',
      'assets/word-fonts',
      'assets/feed-backgrounds',
      'assets/feed-music',
      'tokens.json',
    ];
    for (const path of files) {
      cpSync(join(uk, path), join(editionDir, path), { recursive: true });
    }
    editJson(editionDir, 'edition.json', (config) => ({
      ...config,
      wordOfTheDayFont: readJson(join(uk, 'edition.json'))['wordOfTheDayFont'],
    }));

    expect(check(editionDir)).toEqual([]);
  });
});

describe('Curated Collections', () => {
  it('writes the collections to the pack and reads them back in id order, their Entries in order', async () => {
    const outFile = packPath();
    const result = build({ editionDir: fixtureDir('valid'), outFile });
    expect(result.ok).toBe(true);

    const pack = openLanguagePack(outFile);
    try {
      expect(await pack.listCuratedCollections()).toEqual([
        {
          id: 'cc_fx0001',
          name: 'Тестова добірка',
          description: 'Два слова і виправлення для тестів.',
          publishedOn: '2026-01-01',
          entryIds: ['w_fx0003', 'c_fx0003'],
          retired: false,
        },
        {
          id: 'cc_fx0002',
          name: 'Пізніша добірка',
          description: 'Виходить на рейку влітку.',
          publishedOn: '2026-06-01',
          entryIds: ['c_fx0004', 'w_fx0003'],
          retired: false,
        },
      ]);
    } finally {
      pack.close();
    }
  });

  it('writes no rows of a Retired collection', async () => {
    const editionDir = copyFixture('valid');
    editRecord(editionDir, 'cc_fx0001', (collection) => ({ ...collection, retired: true }));
    const outFile = packPath();
    const result = build({ editionDir, outFile });
    if (!result.ok) throw new Error(result.errors.map(formatBuildError).join('\n'));

    const pack = openLanguagePack(outFile);
    try {
      expect((await pack.listCuratedCollections()).map(({ id }) => id)).toEqual(['cc_fx0002']);
    } finally {
      pack.close();
    }
  });

  it('writes the pictogram of a Category or Correction Category, and the Edition default it may name', async () => {
    const editionDir = copyFixture('valid');
    editJson(editionDir, 'edition.json', (config) => ({
      ...config,
      curatedCollectionPictogram: 'shop',
    }));
    addRecords(
      editionDir,
      'curatedCollection',
      {
        id: 'cc_fx0003',
        name: 'Добірка природи',
        description: 'З піктограмою Категорії.',
        publishedOn: '2026-02-01',
        entryIds: ['w_fx0003'],
        pictogram: 'nature',
      },
      {
        id: 'cc_fx0004',
        name: 'Добірка крамниці',
        description: 'З піктограмою Категорії виправлень.',
        publishedOn: '2026-02-02',
        entryIds: ['w_fx0003'],
        pictogram: 'shop',
      },
    );
    const outFile = packPath();
    const result = build({ editionDir, outFile });
    if (!result.ok) throw new Error(result.errors.map(formatBuildError).join('\n'));

    const pack = openLanguagePack(outFile);
    try {
      const pictograms = (await pack.listCuratedCollections()).map(({ id, pictogram }) => [
        id,
        pictogram,
      ]);
      expect(pictograms).toEqual([
        ['cc_fx0001', undefined],
        ['cc_fx0002', undefined],
        ['cc_fx0003', 'nature'],
        ['cc_fx0004', 'shop'],
      ]);
    } finally {
      pack.close();
    }
  });

  it('refuses an Edition default pictogram naming no Category', () => {
    const editionDir = copyFixture('valid');
    editJson(editionDir, 'edition.json', (config) => ({
      ...config,
      curatedCollectionPictogram: 'weather',
    }));

    expect(buildErrors(editionDir)).toContainEqual(
      expect.objectContaining({
        file: 'edition.json',
        field: 'curatedCollectionPictogram',
        message: 'Unknown Category id "weather"',
      }),
    );
  });

  it('builds an Edition without collections, with no collections in its pack', async () => {
    const editionDir = copyFixture('valid');
    editRecords(editionDir, (kind, records) => (kind === 'curatedCollection' ? [] : records));
    const outFile = packPath();
    expect(build({ editionDir, outFile }).ok).toBe(true);

    const pack = openLanguagePack(outFile);
    try {
      expect(await pack.listCuratedCollections()).toEqual([]);
    } finally {
      pack.close();
    }
  });

  it.each([
    [
      'an Entry the Edition does not have',
      { entryIds: ['w_fx0003', 'w_fx9999'] },
      'entryIds.1',
      /no entry w_fx9999/i,
    ],
    ['a Retired Entry', { entryIds: ['w_fx0001'] }, 'entryIds.0', /w_fx0001 is a retired entry/i],
    [
      'a duplicate collection id',
      { id: 'cc_fx0001' },
      'id',
      /duplicate curated collection id.*snapshot:curatedCollection\/cc_fx0001/i,
    ],
    ['an unreadable date', { publishedOn: '2026-13-01' }, 'publishedOn', /./],
    ['a repeated Entry', { entryIds: ['w_fx0003', 'w_fx0003'] }, 'entryIds', /at most once/i],
    [
      'a pictogram naming no Category',
      { pictogram: 'weather' },
      'pictogram',
      /weather.*no category or correction category/i,
    ],
  ])('refuses %s', (_name, change, field, message) => {
    const editionDir = copyFixture('valid');
    const collection = {
      id: 'cc_fx0003',
      name: 'Зламана добірка',
      description: 'Для тесту відмови.',
      publishedOn: '2026-02-01',
      entryIds: ['w_fx0003'],
      ...change,
    };
    addRecords(editionDir, 'curatedCollection', collection);

    const errors = buildErrors(editionDir);

    expect(errors).toContainEqual(
      expect.objectContaining({
        file: fileOf('curatedCollection', collection.id),
        field,
        message: expect.stringMatching(message) as string,
      }),
    );
  });
});

describe('content targets', () => {
  /** A copy of the valid fixture: 2 live Words (rarity 1 and 3, both in "speech"), 4 Corrections, 2 Idioms. */
  function editionWithTargets(contentTargets: Json): string {
    const editionDir = copyFixture('valid');
    editJson(editionDir, 'edition.json', (config) => ({ ...config, contentTargets }));
    return editionDir;
  }

  function missedTargets(editionDir: string) {
    const result = build({ editionDir, outFile: packPath() });
    if (!result.ok) throw new Error(result.errors.map(formatBuildError).join('\n'));
    const { contentTargets } = editionFiles(editionDir).read('config');
    return missedTargetsOf(result.report, contentTargets ?? {});
  }

  it('misses nothing when the content meets every target the Edition declares', () => {
    const editionDir = editionWithTargets({
      minWords: 2,
      minCorrections: 4,
      minIdioms: 2,
      minWordsPerCategory: 0,
      everyWordHasStress: true,
    });

    expect(missedTargets(editionDir)).toEqual([]);
  });

  it('misses the Word count when there are fewer live Words than the target', () => {
    const editionDir = editionWithTargets({ minWords: 3 });

    expect(missedTargets(editionDir)).toEqual([
      { target: 'minWords', message: '2 Words, below the target of 3' },
    ]);
  });

  it('misses the Correction count when there are fewer Corrections than the target', () => {
    const editionDir = editionWithTargets({ minCorrections: 5 });

    expect(missedTargets(editionDir)).toEqual([
      { target: 'minCorrections', message: '4 Corrections, below the target of 5' },
    ]);
  });

  it('misses the Idiom count when there are fewer live Idioms than the target', () => {
    const editionDir = editionWithTargets({ minIdioms: 3 });

    expect(missedTargets(editionDir)).toEqual([
      { target: 'minIdioms', message: '2 Idioms, below the target of 3' },
    ]);
  });

  it('misses the per-Category target, naming every Category that falls short', () => {
    const editionDir = editionWithTargets({ minWordsPerCategory: 1 });

    expect(missedTargets(editionDir)).toEqual([
      {
        target: 'minWordsPerCategory',
        message: 'Category "nature" has 0 Words, below the target of 1',
      },
    ]);
  });

  it('takes a Category floor over the per-Category target for the Categories it names', () => {
    const editionDir = editionWithTargets({
      minWordsPerCategory: 1,
      minWordsByCategory: { nature: 0 },
    });

    expect(missedTargets(editionDir)).toEqual([]);
  });

  it('misses the per-Category target of Corrections, naming every Category that falls short', () => {
    const editionDir = editionWithTargets({ minCorrectionsPerCategory: 2 });

    expect(missedTargets(editionDir)).toEqual([
      {
        target: 'minCorrectionsPerCategory',
        message: 'Category "shop" has 1 Corrections, below the target of 2',
      },
    ]);
  });

  it('misses a Category floor, naming the Category that falls short', () => {
    const editionDir = editionWithTargets({
      minWordsPerCategory: 0,
      minWordsByCategory: { speech: 3 },
    });

    expect(missedTargets(editionDir)).toEqual([
      {
        target: 'minWordsByCategory',
        message: 'Category "speech" has 2 Words, below the target of 3',
      },
    ]);
  });

  it('misses a Category floor for a Category the Edition does not have, so a typo never goes unseen', () => {
    const editionDir = editionWithTargets({ minWordsByCategory: { natrue: 0 } });

    expect(missedTargets(editionDir)).toEqual([
      { target: 'minWordsByCategory', message: 'No Category "natrue" in the Edition' },
    ]);
  });

  it('misses the rarity target, naming every rarity without Words', () => {
    const editionDir = editionWithTargets({ everyRarity: true });

    expect(missedTargets(editionDir)).toEqual([
      { target: 'everyRarity', message: 'No Words of rarity 2, 4, 5' },
    ]);
  });

  it('meets the rarity target once every rarity has a Word', () => {
    const editionDir = editionWithTargets({ everyRarity: true });
    const word = recordJson(editionDir, 'w_fx0002');
    for (const rarity of [2, 4, 5]) {
      const id = `w_fxr00${String(rarity)}`;
      addRecords(editionDir, 'word', {
        ...word,
        id,
        rarity,
        primaryDefinition: `Значення рідкісності ${String(rarity)}.`,
        correctionIds: [],
      });
    }

    expect(missedTargets(editionDir)).toEqual([]);
  });

  it('misses the Stress target when Words have no Stress', () => {
    const editionDir = editionWithTargets({ everyWordHasStress: true });
    editJson(editionDir, 'edition.json', (config) => ({
      ...config,
      languageTraits: {
        ...(config['languageTraits'] as Json),
        stress: { marked: false },
      },
    }));
    editWords(editionDir, (word) => ({ ...word, stress: undefined }));

    expect(missedTargets(editionDir)).toEqual([
      { target: 'everyWordHasStress', message: '2 of 2 Words have no Stress' },
    ]);
  });

  it('declares no targets when the Edition config names none', () => {
    expect(missedTargets(fixtureDir('valid'))).toEqual([]);
  });

  it('rejects content targets it cannot read, so a typo never switches a target off', () => {
    const editionDir = editionWithTargets({ minWords: 2, minWordz: 900 });

    expect(buildErrors(editionDir)).toEqual([
      expect.objectContaining({
        file: 'edition.json',
        field: 'contentTargets.minWordz',
        message: expect.stringMatching(/unknown field/i) as string,
      }),
    ]);
  });
});
