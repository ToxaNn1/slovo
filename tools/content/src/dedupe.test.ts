import { describe, expect, it } from 'vitest';

import { dedupeWords, wordCopies } from './dedupe';
import { backend, fakeIo, refused } from './test-support';

const word = (id: string, lemma: string, stress = [1], partOfSpeech = 'noun') => ({
  id,
  fields: { lemma, stress, partOfSpeech },
});

describe('wordCopies', () => {
  it('keeps every draft of a Lemma in its earliest Batch, senses included, and names the later ones', () => {
    const first = {
      id: 'b1',
      description: 'chunk 1',
      // Two senses of one Lemma, drafted as two Words in one Batch.
      drafts: [word('w1', 'пелена', [5]), word('w2', 'пелена', [5]), word('w3', 'шихта')],
    };
    const second = {
      id: 'b2',
      description: 'chunk 2',
      drafts: [word('w4', 'Пеле́на', [5]), word('w5', 'обрость')],
    };
    const third = {
      id: 'b3',
      description: 'chunk 3',
      // Another stress or part of speech is another Word: it stays.
      drafts: [word('w6', 'шихта', [3]), word('w7', 'шихта', [1], 'verb'), word('w8', 'обрость')],
    };

    expect(wordCopies([first, second, third])).toEqual([
      { batchId: 'b2', id: 'w4', lemma: 'Пеле́на', keptIn: 'chunk 1' },
      { batchId: 'b3', id: 'w8', lemma: 'обрость', keptIn: 'chunk 2' },
    ]);
  });
});

describe('dedupe words', () => {
  const batch = (id: string, description: string) => ({
    id,
    editionId: 'uk',
    author: 'local-mac',
    createdAt: '2026-12-10T21:00:00.000Z',
    description,
    added: 1,
    changed: 0,
    overLimit: false,
    revision: 'batch-1',
  });
  const record = (id: string, lemma: string, outcome = 'held') => ({
    kind: 'word',
    id,
    label: lemma,
    line: '',
    fields: { lemma, stress: [1], partOfSpeech: 'noun' },
    outcome,
    change: 'added',
    before: null,
  });
  const records: Record<string, unknown[]> = {
    b1: [record('w1', 'шихта'), record('w2', 'обрость', 'returned')],
    b2: [record('w3', 'шихта'), record('w4', 'обрость')],
    b3: [record('w5', 'шихта')],
  };
  const served = (withdraw: (input: Record<string, unknown>) => unknown) =>
    backend({
      batches: () => ({
        batches: [batch('b1', 'chunk 1'), batch('b2', 'chunk 2'), batch('b3', 'chunk 3')],
      }),
      batchRecords: ({ batchId }) => ({ records: records[String(batchId)] }),
      withdrawDrafts: withdraw,
    });

  it('prints the copies and withdraws nothing without --apply', async () => {
    const { api, calls } = served(() => ({ returned: [], closed: false }));
    const { io, printed } = fakeIo();

    expect(await dedupeWords(api, { editionId: 'uk', apply: false }, io)).toBe(0);

    expect(printed[0]).toBe('4 held Word drafts in 3 Batches: 2 copies in 2 Batches');
    expect(printed).toContain('шихта\tout of «chunk 2»\tkept in «chunk 1»');
    // A returned draft is out of the queue: the held one of chunk 2 is the first.
    expect(printed.some((line) => line.startsWith('обрость'))).toBe(false);
    expect(calls.some(({ procedure }) => procedure === 'withdrawDrafts')).toBe(false);
  });

  it('withdraws the copies batch by batch and names a Batch the token may not touch', async () => {
    const { api, calls } = served(({ batchId, records: named }) => {
      if (batchId === 'b3') throw refused('NOT_FOUND', 404);
      return { returned: (named as { id: string }[]).map(({ id }) => id), closed: true };
    });
    const { io, printed, problems } = fakeIo();

    expect(await dedupeWords(api, { editionId: 'uk', apply: true }, io)).toBe(1);

    const withdrawals = calls.filter(({ procedure }) => procedure === 'withdrawDrafts');
    expect(withdrawals.map(({ input }) => [input['batchId'], input['records']])).toEqual([
      ['b2', [{ kind: 'word', id: 'w3' }]],
      ['b3', [{ kind: 'word', id: 'w5' }]],
    ]);
    expect(withdrawals[0]?.input['reason']).toContain('chunk 1');
    expect(printed).toContain('b2: every draft was a copy, the Batch closed');
    expect(printed).toContain('withdrawn 1 copies; 1 Batches refused');
    expect(problems.some((line) => line.startsWith('b3: NOT_FOUND'))).toBe(true);
  });
});
