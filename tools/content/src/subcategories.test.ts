import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EDITIONS_DIR, openEditionWithoutRecords } from '@slovo/language-pack/edition';
import { describe, expect, it } from 'vitest';

import { setSubcategories } from './subcategories';
import { BATCH, backend, fakeIo, refused } from './test-support';

const { config } = openEditionWithoutRecords(EDITIONS_DIR, 'uk');

/** The first Category with Subcategories, and the first with none. */
const split = config.categories.find(({ subcategories }) => subcategories !== undefined);
const whole = config.categories.find(({ subcategories }) => subcategories === undefined);
const [first = '', second = ''] = split?.subcategories?.map(({ id }) => id) ?? [];
const splitId = split?.id ?? '';
const wholeId = whole?.id ?? '';

function jsonFile(value: unknown): string {
  const file = join(mkdtempSync(join(tmpdir(), 'subcategories-')), 'words.json');
  writeFileSync(file, JSON.stringify(value));
  return file;
}

/** The record the API holds. */
const record = (fields: Record<string, unknown> = {}) => ({
  fields: { id: 'w_aaaaaa', lemma: 'обрій', categoryId: splitId, ...fields },
  recordVersion: 3,
  retired: false,
});

const run = (
  api: ReturnType<typeof backend>['api'],
  words: unknown,
  apply: boolean,
  io: ReturnType<typeof fakeIo>['io'],
) => setSubcategories(api, { editionId: 'uk', file: jsonFile(words), config, apply }, io);

describe('setSubcategories, a dry run (the default)', () => {
  it('prints what it would write, opening no batch and editing nothing', async () => {
    const { api, calls } = backend({
      record: ({ id }) => record(id === 'w_bbbbbb' ? { id, subcategoryId: first } : { id }),
    });
    const { io, printed } = fakeIo();

    const code = await run(api, { w_aaaaaa: first, w_bbbbbb: second }, false, io);

    expect(code).toBe(0);
    expect(calls.map(({ procedure }) => procedure)).toEqual(['record', 'record']);
    expect(printed).toEqual([
      `would edit w_aaaaaa обрій: ${splitId}, ${first}`,
      `would edit w_bbbbbb обрій: ${splitId}, ${first} → ${second}`,
      'dry run: 2 to write, 0 skipped, 0 refused; nothing written (--apply writes)',
    ]);
  });

  it("refuses a Subcategory that is not of the Word's own Category, exiting 1", async () => {
    const { api } = backend({
      record: ({ id }) => record(id === 'w_bbbbbb' ? { id, categoryId: wholeId } : { id }),
    });
    const { io, problems } = fakeIo();

    const code = await run(api, { w_aaaaaa: 'no-such', w_bbbbbb: first }, false, io);

    expect(code).toBe(1);
    expect(problems).toEqual([
      `w_aaaaaa обрій: "no-such" is not of its Category "${splitId}"`,
      `w_bbbbbb обрій: "${first}" is not of its Category "${wholeId}"`,
    ]);
  });

  it('prints the moves to another Category, with a Subcategory or without one', async () => {
    const { api, calls } = backend({
      record: ({ id }) =>
        record(id === 'w_aaaaaa' ? { id, subcategoryId: first } : { id, categoryId: wholeId }),
    });
    const { io, printed } = fakeIo();

    const code = await run(
      api,
      {
        w_aaaaaa: { from: splitId, category: wholeId, subcategory: null },
        w_bbbbbb: { from: wholeId, category: splitId, subcategory: second },
      },
      false,
      io,
    );

    expect(code).toBe(0);
    expect(calls.map(({ procedure }) => procedure)).toEqual(['record', 'record']);
    expect(printed).toEqual([
      `would move w_aaaaaa обрій: ${splitId}, ${first} → ${wholeId}`,
      `would move w_bbbbbb обрій: ${wholeId} → ${splitId}, ${second}`,
      'dry run: 2 to write, 0 skipped, 0 refused; nothing written (--apply writes)',
    ]);
  });

  it('refuses a move from a Category the Word has left, to no Category, or to a Subcategory not of it', async () => {
    const { api } = backend({ record: ({ id }) => record({ id }) });
    const { io, problems } = fakeIo();

    const code = await run(
      api,
      {
        w_aaaaaa: { from: 'elsewhere', category: wholeId, subcategory: null },
        w_bbbbbb: { from: splitId, category: 'nowhere', subcategory: null },
        w_cccccc: { from: splitId, category: wholeId, subcategory: first },
      },
      false,
      io,
    );

    expect(code).toBe(1);
    expect(problems).toEqual([
      `w_aaaaaa обрій: is in "${splitId}" now, not in "elsewhere"`,
      'w_bbbbbb обрій: "nowhere" is no Category of the Edition',
      `w_cccccc обрій: "${first}" is not of its Category "${wholeId}"`,
    ]);
  });

  it.each([
    ['a move that says no Category it is from', { w_aaaaaa: { category: 'x', subcategory: null } }],
    ['an array', [{ id: 'w_aaaaaa' }]],
    ['a key that is no Word id', { i_aaaaaa: 'x' }],
    ['a value that is no id', { w_aaaaaa: 3 }],
  ])('refuses a file that holds %s, reading nothing', async (_name, words) => {
    const { api, calls } = backend({});
    const { io, problems } = fakeIo();

    expect(await run(api, words, false, io)).toBe(1);
    expect(calls).toEqual([]);
    expect(problems).toHaveLength(1);
  });
});

describe('setSubcategories --apply, through the content write API', () => {
  it('edits each Word in one batch from the version it read, changing only its Subcategory', async () => {
    const { api, calls } = backend({
      record: ({ id }) => record({ id }),
      openBatch: () => ({ batchId: BATCH }),
      edit: ({ id }) => ({
        status: 'held',
        id,
        recordVersion: 4,
        contentVersion: 42,
        batchId: BATCH,
      }),
    });
    const { io, printed } = fakeIo();

    const code = await run(api, { w_aaaaaa: first, w_bbbbbb: second }, true, io);

    expect(code).toBe(0);
    expect(calls.map(({ procedure }) => procedure)).toEqual([
      'record',
      'openBatch',
      'edit',
      'record',
      'edit',
    ]);
    expect(calls[2]?.input).toEqual({
      editionId: 'uk',
      kind: 'word',
      id: 'w_aaaaaa',
      batchId: BATCH,
      recordVersion: 3,
      fields: { lemma: 'обрій', categoryId: splitId, subcategoryId: first },
    });
    expect(printed).toEqual([
      `w_aaaaaa v4 held batch ${BATCH}: waits for the owner in the Content queue`,
      `w_bbbbbb v4 held batch ${BATCH}: waits for the owner in the Content queue`,
      'written 2 Words, 0 skipped, 0 refused',
    ]);
  });

  it('moves a Word to another Category, dropping the Subcategory it leaves, and skips one already moved', async () => {
    const { api, calls } = backend({
      record: ({ id }) =>
        record(id === 'w_aaaaaa' ? { id, subcategoryId: first } : { id, categoryId: wholeId }),
      openBatch: () => ({ batchId: BATCH }),
      edit: ({ id }) => ({
        status: 'held',
        id,
        recordVersion: 4,
        contentVersion: 42,
        batchId: BATCH,
      }),
    });
    const { io, printed } = fakeIo();
    const move = { from: splitId, category: wholeId, subcategory: null };

    const code = await run(api, { w_aaaaaa: move, w_bbbbbb: move }, true, io);

    expect(code).toBe(0);
    expect(calls.filter(({ procedure }) => procedure === 'edit').map(({ input }) => input)).toEqual(
      [
        {
          editionId: 'uk',
          kind: 'word',
          id: 'w_aaaaaa',
          batchId: BATCH,
          recordVersion: 3,
          fields: { lemma: 'обрій', categoryId: wholeId },
        },
      ],
    );
    expect(printed.at(-1)).toBe('written 1 Words, 1 skipped, 0 refused');
  });

  it('skips a Retired Word and one already in its Subcategory, opening no batch for them', async () => {
    const { api, calls } = backend({
      record: ({ id }) =>
        id === 'w_aaaaaa'
          ? { ...record({ id }), retired: true }
          : record({ id, subcategoryId: first }),
    });
    const { io, printed, problems } = fakeIo();

    const code = await run(api, { w_aaaaaa: first, w_bbbbbb: first }, true, io);

    expect(code).toBe(0);
    expect(calls.map(({ procedure }) => procedure)).toEqual(['record', 'record']);
    expect(problems).toEqual(['w_aaaaaa обрій: Retired, skipped']);
    expect(printed).toEqual(['written 0 Words, 2 skipped, 0 refused']);
  });

  it("prints the API's refusal of a write, goes on with the next Word and exits 1", async () => {
    const { api } = backend({
      record: ({ id }) => record({ id }),
      openBatch: () => ({ batchId: BATCH }),
      edit: ({ id }) => {
        if (id === 'w_aaaaaa') {
          throw refused('REFUSED', 422, {
            refusals: [{ rule: 'subcategory', field: 'subcategoryId', message: 'Not of it' }],
          });
        }
        return { status: 'held', id, recordVersion: 4, contentVersion: 42, batchId: BATCH };
      },
    });
    const { io, printed, problems } = fakeIo();

    const code = await run(api, { w_aaaaaa: first, w_bbbbbb: first }, true, io);

    expect(code).toBe(1);
    expect(problems).toEqual(['w_aaaaaa: REFUSED subcategory (subcategoryId): Not of it']);
    expect(printed.at(-1)).toBe('written 1 Words, 0 skipped, 1 refused');
  });
});
