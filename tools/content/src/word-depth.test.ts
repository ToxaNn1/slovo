import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { BATCH, backend, fakeIo, refused } from './test-support';
import { applyWordDepth } from './word-depth';

const SHORT = 'Ремесло, у якому з глини роблять на крузі посуд і випалюють його.';
const ETYMOLOGY = 'Запозичено з угорської мови, де подібне слово означає «просо».';
const HISTORY = 'Колись так звали будь-яку кашу, а тепер лише рідку страву з пшона.';

/** A row of the review file as the owner leaves it. */
const row = (overrides: Record<string, unknown> = {}) => ({
  id: 'w_aaaaaa',
  lemma: 'гончарство',
  field: 'shortDefinition',
  before: null,
  after: SHORT,
  source: 'primaryDefinition',
  note: '',
  approved: true,
  ...overrides,
});

function reviewFile(rows: unknown): string {
  const file = join(mkdtempSync(join(tmpdir(), 'word-depth-')), 'review.json');
  writeFileSync(file, JSON.stringify(rows));
  return file;
}

/** The record the API holds: the Word's fields as the admin reads them. */
const record = (fields: Record<string, unknown> = {}, recordVersion = 3) => ({
  fields: { id: 'w_aaaaaa', lemma: 'гончарство', primaryDefinition: 'Довге значення.', ...fields },
  recordVersion,
  retired: false,
});

describe('applyWordDepth, a dry run (the default)', () => {
  it('reads each approved Word and prints what it would write, opening no batch and editing nothing', async () => {
    const file = reviewFile([
      row(),
      row({ id: 'w_bbbbbb', lemma: 'куліш', field: 'etymology', after: ETYMOLOGY }),
    ]);
    const { api, calls } = backend({ record: () => record() });
    const { io, printed } = fakeIo();

    const code = await applyWordDepth(api, { editionId: 'uk', file, apply: false }, io);

    expect(code).toBe(0);
    expect(calls.map(({ procedure }) => procedure)).toEqual(['record', 'record']);
    expect(printed).toContain(`would edit w_aaaaaa гончарство: shortDefinition → «${SHORT}»`);
    expect(printed).toContain(`would edit w_bbbbbb куліш: etymology → «${ETYMOLOGY}»`);
    expect(printed.at(-1)).toBe('dry run: 2 to write, 0 skipped; nothing written (--apply writes)');
  });

  it('drafts a Word History in the field `history`', async () => {
    const file = reviewFile([row({ field: 'history', after: HISTORY })]);
    const { api } = backend({ record: () => record() });
    const { io, printed } = fakeIo();

    const code = await applyWordDepth(api, { editionId: 'uk', file, apply: false }, io);

    expect(code).toBe(0);
    expect(printed).toContain(`would edit w_aaaaaa гончарство: history → «${HISTORY}»`);
  });

  it('leaves out every row the owner did not approve, reading nothing for them', async () => {
    const file = reviewFile([row({ approved: false })]);
    const { api, calls } = backend({});
    const { io, printed } = fakeIo();

    const code = await applyWordDepth(api, { editionId: 'uk', file, apply: false }, io);

    expect(code).toBe(0);
    expect(calls).toEqual([]);
    expect(printed).toEqual(['no approved rows: nothing to do']);
  });

  it('refuses a review file that breaks the row schema, reading nothing', async () => {
    const file = reviewFile([row({ field: 'origin' })]);
    const { api, calls } = backend({});
    const { io, problems } = fakeIo();

    const code = await applyWordDepth(api, { editionId: 'uk', file, apply: false }, io);

    expect(code).toBe(1);
    expect(calls).toEqual([]);
    expect(problems.join('\n')).toMatch(/field/);
  });
});

describe('applyWordDepth --apply, through the content write API', () => {
  it('edits each Word once, in one batch, from the record version it read, with only the approved field changed', async () => {
    const file = reviewFile([
      row(),
      row({ field: 'etymology', after: ETYMOLOGY }),
      row({ id: 'w_bbbbbb', lemma: 'куліш', field: 'etymology', after: ETYMOLOGY }),
    ]);
    const { api, calls } = backend({
      record: ({ id }) => ({ ...record({ id }), recordVersion: id === 'w_aaaaaa' ? 3 : 9 }),
      openBatch: () => ({ batchId: BATCH }),
      edit: ({ id, recordVersion }) => ({
        status: 'held',
        id,
        recordVersion: Number(recordVersion) + 1,
        contentVersion: 42,
        batchId: BATCH,
      }),
    });
    const { io, printed } = fakeIo();

    const code = await applyWordDepth(api, { editionId: 'uk', file, apply: true }, io);

    expect(code).toBe(0);
    expect(calls.map(({ procedure }) => procedure)).toEqual([
      'record',
      'openBatch',
      'edit',
      'record',
      'edit',
    ]);
    expect(calls.filter(({ procedure }) => procedure === 'openBatch')).toHaveLength(1);
    expect(calls[2]?.input).toEqual({
      editionId: 'uk',
      kind: 'word',
      id: 'w_aaaaaa',
      batchId: BATCH,
      recordVersion: 3,
      fields: {
        lemma: 'гончарство',
        primaryDefinition: 'Довге значення.',
        shortDefinition: SHORT,
        etymology: ETYMOLOGY,
      },
    });
    expect(calls[4]?.input['recordVersion']).toBe(9);
    expect(printed).toContain(
      `w_aaaaaa v4 held batch ${BATCH}: waits for the owner in the Content queue`,
    );
    expect(printed.at(-1)).toBe('written 2 Words (3 fields), 0 skipped, 0 refused');
  });

  it('skips a field someone changed since the review, and one that already holds the draft', async () => {
    const file = reviewFile([
      row({ field: 'etymology', after: ETYMOLOGY }),
      row({ id: 'w_bbbbbb', lemma: 'куліш' }),
    ]);
    const { api, calls } = backend({
      record: ({ id }) =>
        id === 'w_aaaaaa'
          ? record({ etymology: 'Інше походження, яке вже хтось записав.' })
          : record({ id, shortDefinition: SHORT }),
    });
    const { io, printed, problems } = fakeIo();

    const code = await applyWordDepth(api, { editionId: 'uk', file, apply: true }, io);

    expect(code).toBe(0);
    expect(calls.map(({ procedure }) => procedure)).toEqual(['record', 'record']);
    expect(problems).toEqual([
      'w_aaaaaa гончарство: etymology changed since the review, skipped: «Інше походження, яке вже хтось записав.»',
    ]);
    expect(printed).toContain('w_bbbbbb куліш: shortDefinition already holds the draft, skipped');
    expect(printed.at(-1)).toBe('written 0 Words (0 fields), 2 skipped, 0 refused');
  });

  it('skips a Retired Word', async () => {
    const file = reviewFile([row()]);
    const { api, calls } = backend({ record: () => ({ ...record(), retired: true }) });
    const { io, problems } = fakeIo();

    const code = await applyWordDepth(api, { editionId: 'uk', file, apply: true }, io);

    expect(code).toBe(0);
    expect(calls.map(({ procedure }) => procedure)).toEqual(['record']);
    expect(problems).toEqual(['w_aaaaaa гончарство: Retired, skipped']);
  });

  it("prints the API's refusal of a write, goes on with the next Word and exits 1", async () => {
    const file = reviewFile([row(), row({ id: 'w_bbbbbb', lemma: 'куліш' })]);
    const { api, calls } = backend({
      record: ({ id }) => record({ id }),
      openBatch: () => ({ batchId: BATCH }),
      edit: ({ id }) => {
        if (id === 'w_aaaaaa')
          throw refused('REFUSED', 422, {
            refusals: [
              {
                rule: 'short-definition',
                field: 'shortDefinition',
                message: 'Holds 81 characters',
              },
            ],
          });
        return { status: 'held', id, recordVersion: 4, contentVersion: 42, batchId: BATCH };
      },
    });
    const { io, printed, problems } = fakeIo();

    const code = await applyWordDepth(api, { editionId: 'uk', file, apply: true }, io);

    expect(code).toBe(1);
    expect(calls.filter(({ procedure }) => procedure === 'edit')).toHaveLength(2);
    expect(problems).toEqual([
      'w_aaaaaa: REFUSED short-definition (shortDefinition): Holds 81 characters',
    ]);
    expect(printed.at(-1)).toBe('written 1 Words (1 fields), 0 skipped, 1 refused');
  });
});
