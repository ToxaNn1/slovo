import type { ApiClient } from '@slovo/contracts/api';

type Queue = ApiClient['admin']['contentQueue'];

/** The revision of each Draft of the Batch, read now. */
async function revisionsOf(client: ApiClient, batchId: string) {
  const { records } = await client.admin.contentQueue.batchRecords({ batchId });
  return new Map(records.map(({ kind, id, revision }) => [`${kind} ${id}`, revision]));
}

/** Publishes the named Drafts at the revisions they have now. */
export async function publishSeen(client: ApiClient, input: Parameters<Queue['publishBatch']>[0]) {
  const revisions = await revisionsOf(client, input.batchId);
  return client.admin.contentQueue.publishBatch({
    ...input,
    records: input.records.map((record) => ({
      ...record,
      revision: revisions.get(`${record.kind} ${record.id}`),
    })),
  });
}

/** Edits a Draft from the revision it has now. */
export async function editSeen(client: ApiClient, input: Parameters<Queue['editDraft']>[0]) {
  const revision = (await revisionsOf(client, input.batchId)).get(`${input.kind} ${input.id}`);
  return client.admin.contentQueue.editDraft({ ...input, revision });
}
