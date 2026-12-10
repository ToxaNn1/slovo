// Appends one extra Definition to two held Word Drafts, every other field
// unchanged, in their own batches (wave #2640: when dictionaries give a Word two
// senses, both are kept). Run from tools/content:
//   npx tsx ../../scripts/content-wave/two-senses.mts
// with SLOVO_API_URL and SLOVO_AGENT_TOKEN of the Агент that wrote the batches.
import { apiFromEnv } from '../../tools/content/src/api.ts';

const senses = [
  {
    id: 'w_05z3i5',
    batchId: '7a34eb1f-efa3-42bf-8e03-b8b8bbf7ff03',
    text: 'Товстий канат, по якому через річку перетягують пором.',
  },
  {
    id: 'w_kpygo0',
    batchId: '1acf0851-c8a2-4205-a30d-ee234ecd1a23',
    text: 'Внутрішній потяг, схильність людини до чогось.',
  },
];

const api: any = apiFromEnv(console.error);
let failed = false;
for (const { id, batchId, text } of senses) {
  try {
    const { records } = await api.admin.contentQueue.batchRecords({ batchId });
    const draft = records.find((r: any) => r.kind === 'word' && r.id === id);
    if (!draft) throw new Error(`no Draft ${id} in batch ${batchId}`);
    // A Draft the batch added is edited from the version it will publish at (1);
    // a changed one from the live record's version.
    const recordVersion =
      draft.change === 'added'
        ? 1
        : (await api.admin.content.record({ editionId: 'uk', kind: 'word', id })).recordVersion;
    const extraDefinitions = [...(draft.fields.extraDefinitions ?? []), text];
    const written = await api.admin.content.edit({
      editionId: 'uk',
      kind: 'word',
      id,
      batchId,
      recordVersion,
      fields: { ...draft.fields, extraDefinitions },
      reason: 'Second dictionary sense kept as an extra Definition (#2640).',
    });
    console.log(`${id} ${draft.change} v${recordVersion} -> ${JSON.stringify(written)}`);
    console.log(`${id} extraDefinitions ${JSON.stringify(extraDefinitions)}`);
  } catch (error: any) {
    failed = true;
    console.log(
      `${id} ERROR ${error?.message ?? String(error)} ${JSON.stringify(error?.data ?? '')}`,
    );
  }
}
process.exit(failed ? 1 : 0);
