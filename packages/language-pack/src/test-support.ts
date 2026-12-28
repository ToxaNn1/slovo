import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, URL } from 'node:url';

import { FeatureSwitchStateSchema, featureSwitchStates } from '@slovo/contracts';
import type { ContentSnapshot } from '@slovo/contracts/api';
import { STRESS_MARK } from '@slovo/core';
import { loadEdition } from '@slovo/core/testing';
import { afterAll } from 'vitest';
import { z } from 'zod';

import { buildFromSnapshot, type BuildResult } from './build';
import { EDITIONS_DIR, openEditionWithoutRecords } from './edition-folder';
import { readSnapshotFile } from './snapshot-source';

// Helpers the Language Pack tests share. No module of the package imports them.

/** The UA Edition's folder. */
export const ukrainianFolder = openEditionWithoutRecords(EDITIONS_DIR, 'uk');

/** The UA Edition, loaded by the Core from its config file as the app loads it. */
export const ukrainian = loadEdition(
  JSON.parse(readFileSync(ukrainianFolder.path('config'), 'utf8')) as unknown,
);

/**
 * The UA Edition's seed snapshot file: the committed slice of the backend's
 * snapshot an empty database is seeded from. Tests across the repo read it,
 * here and in the content tools.
 */
export const UK_SEED_SNAPSHOT = join(ukrainianFolder.dir, 'seed-snapshot.json');

/** The UA Edition's seed snapshot, read fresh as the import reads it. */
export function ukrainianSnapshot(): ContentSnapshot {
  return readSnapshotFile(UK_SEED_SNAPSHOT);
}

/** A file of this package's `fixtures/`. */
export function fixtureFile(name: string): string {
  return fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url));
}

const fixtureCopies = new Map<string, string>();

// The copies serve every test of the file that imports this module and go once it is done.
afterAll(() => {
  for (const dir of fixtureCopies.values()) rmSync(dirname(dir), { recursive: true, force: true });
  fixtureCopies.clear();
});

/**
 * The folder of a fixture Edition of this package's `fixtures/`, as an
 * Edition is read: a copy whose `edition.json` declares every Feature Switch,
 * `on` but those the fixture states (ADR 0199). Made once per name and
 * removed after the test file's tests.
 */
export function fixtureDir(name: string): string {
  const made = fixtureCopies.get(name);
  if (made !== undefined) return made;
  const dir = join(mkdtempSync(join(tmpdir(), 'slovo-fixture-')), name);
  cpSync(fixtureFile(name), dir, { recursive: true });
  const configFile = join(dir, 'edition.json');
  const config = z
    .looseObject({ featureSwitches: z.record(z.string(), FeatureSwitchStateSchema) })
    .parse(JSON.parse(readFileSync(configFile, 'utf8')));
  const featureSwitches = featureSwitchStates(config.featureSwitches);
  writeFileSync(configFile, `${JSON.stringify({ ...config, featureSwitches }, null, 2)}\n`);
  fixtureCopies.set(name, dir);
  return dir;
}

/**
 * The valid fixture Edition's seed snapshot: its records, as the backend
 * serves them, read fresh as the import reads it. The folder gives the
 * config and assets alone.
 */
export function validSnapshot(): ContentSnapshot {
  return readSnapshotFile(join(fixtureDir('valid'), 'seed-snapshot.json'));
}

/** Builds the UA Language Pack as the app build does: the folder's config and assets, the seed snapshot's records. */
export function buildUkrainianPack(outFile: string): BuildResult {
  return buildFromSnapshot({
    editionDir: ukrainianFolder.dir,
    snapshot: ukrainianSnapshot(),
    outFile,
  });
}

/** Which letters of a `fontWith` font don't hold the Stress mark over them. */
interface StressFaults {
  /** Letters with no anchor for the mark, so it lands beside them. */
  readonly unanchored?: string;
  /** Letters whose anchor sets the mark past their edge. */
  readonly misplaced?: string;
}

/**
 * A font file with a glyph for each of the given characters and no other:
 * the smallest TrueType file the Edition check reads, with a character map
 * (`cmap`, one format 4 subtable), an empty outline with bounds per glyph
 * (`head`, `loca`, `glyf`) and one `mark` lookup (`GPOS`) that sets the Stress
 * mark over every other glyph but the faulty ones. Characters outside the
 * Basic Multilingual Plane are not supported.
 */
export function fontWith(characters: string, faults: StressFaults = {}): Buffer {
  const codes = [...new Set(Array.from(characters, (character) => character.charCodeAt(0)))].sort(
    (a, b) => a - b,
  );
  return fontFile({
    GPOS: markTable(codes, faults),
    cmap: characterMapTable(codes),
    ...outlineTables(codes),
  });
}

/** The code of the Stress mark, and where the anchors of a `fontWith` font stand. */
const STRESS_CODE = STRESS_MARK.charCodeAt(0);
const LETTER = { left: 100, right: 500, anchor: 300, anchorPastEdge: 700 };
const MARK = { left: -300, right: -100, anchor: -200 };

const uint16s = (...values: readonly number[]) => {
  const bytes = Buffer.alloc(2 * values.length);
  values.forEach((value, index) => bytes.writeUInt16BE(value & 0xffff, 2 * index));
  return bytes;
};

/** A font file of these tables, given in the order of their tags. */
function fontFile(tables: Readonly<Record<string, Buffer>>): Buffer {
  const entries = Object.entries(tables);
  const header = Buffer.alloc(12 + 16 * entries.length);
  header.writeUInt32BE(0x00010000, 0);
  header.writeUInt16BE(entries.length, 4);
  let offset = header.length;
  const padded = entries.map(([tag, table], index) => {
    const record = 12 + 16 * index;
    header.write(tag, record, 'latin1');
    header.writeUInt32BE(offset, record + 8);
    header.writeUInt32BE(table.length, record + 12);
    const bytes = Buffer.concat([table, Buffer.alloc(-table.length & 3)]);
    offset += bytes.length;
    return bytes;
  });
  return Buffer.concat([header, ...padded]);
}

/** One segment per character, mapping it to glyph 1, 2, … in turn, and the closing segment. */
function characterMapTable(codes: readonly number[]): Buffer {
  const segments = [
    ...codes.map((code, index) => ({ code, delta: index + 1 - code })),
    { code: 0xffff, delta: 1 },
  ];
  const ends = segments.map(({ code }) => code);
  const deltas = segments.map(({ delta }) => delta);
  const count = segments.length;
  return uint16s(
    0,
    1,
    3,
    1,
    0,
    12,
    4,
    16 + 8 * count,
    0,
    2 * count,
    0,
    0,
    0,
    ...ends,
    0,
    ...ends,
    ...deltas,
    ...segments.map(() => 0),
  );
}

/** Each glyph's bounds, with no contour, after the empty glyph 0. */
function outlineTables(codes: readonly number[]) {
  const head = Buffer.alloc(54);
  head.writeUInt16BE(1000, 18);
  head.writeInt16BE(1, 50);
  const glyphs = codes.map((code) => {
    const { left, right } = code === STRESS_CODE ? MARK : LETTER;
    return uint16s(0, left, 0, right, 700, 0);
  });
  const loca = Buffer.alloc(4 * (codes.length + 2));
  glyphs.forEach((glyph, index) => {
    loca.writeUInt32BE(glyph.length * (index + 1), 4 * (index + 2));
  });
  return { glyf: Buffer.concat(glyphs), head, loca };
}

/** One `mark` feature with one mark-to-base lookup of the Stress mark. */
function markTable(codes: readonly number[], faults: StressFaults): Buffer {
  const glyphOf = (code: number) => codes.indexOf(code) + 1;
  const isIn = (letters: string | undefined, code: number) =>
    letters?.includes(String.fromCharCode(code)) === true;
  const marks = codes.filter((code) => code === STRESS_CODE);
  const bases = codes.filter((code) => code !== STRESS_CODE && !isIn(faults.unanchored, code));
  const markCoverage = uint16s(1, marks.length, ...marks.map(glyphOf));
  const baseCoverage = uint16s(1, bases.length, ...bases.map(glyphOf));
  const anchorsAt = 2 + 2 * bases.length;
  const markArray = uint16s(
    marks.length,
    ...marks.flatMap(() => [0, 2 + 4 * marks.length]),
    1,
    MARK.anchor,
    700,
  );
  const baseArray = uint16s(
    bases.length,
    ...bases.map((_, index) => anchorsAt + 6 * index),
    ...bases.flatMap((code) => [
      1,
      isIn(faults.misplaced, code) ? LETTER.anchorPastEdge : LETTER.anchor,
      700,
    ]),
  );
  const markArrayAt = 12 + markCoverage.length + baseCoverage.length;
  return Buffer.concat([
    // The header, no script, the feature list and the lookup list.
    uint16s(1, 0, 10, 12, 26, 0),
    uint16s(1),
    Buffer.from('mark', 'latin1'),
    uint16s(8, 0, 1, 0),
    uint16s(1, 4, 4, 0, 1, 8),
    uint16s(1, 12, 12 + markCoverage.length, 1, markArrayAt, markArrayAt + markArray.length),
    markCoverage,
    baseCoverage,
    markArray,
    baseArray,
  ]);
}
