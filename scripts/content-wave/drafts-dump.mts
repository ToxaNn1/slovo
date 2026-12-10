// Dumps the held Word Drafts of the given batches, fields unchanged, one JSON
// line per Draft (wave #2640). Read-only. Run from tools/content:
//   npx tsx ../../scripts/content-wave/drafts-dump.mts <out.jsonl> <batch id>...
// with SLOVO_API_URL and SLOVO_AGENT_TOKEN of the Агент that wrote the batches.
import { writeFileSync } from 'node:fs';
import { apiFromEnv } from '../../tools/content/src/api.ts';

const [out, ...batchIds] = process.argv.slice(2);
const api: any = apiFromEnv(console.error);
const lines: string[] = [];
const counts: string[] = [];
for (const batchId of batchIds) {
  try {
    const { records } = await api.admin.contentQueue.batchRecords({ batchId });
    const words = records.filter((r: any) => r.kind === 'word');
    for (const r of words) lines.push(JSON.stringify({ batch: batchId, id: r.id, ...r.fields }));
    counts.push(`${batchId.slice(0, 8)} ${words.length}`);
  } catch (error) {
    counts.push(
      `${batchId.slice(0, 8)} ERROR ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}
writeFileSync(out, lines.length ? lines.join('\n') + '\n' : '');
console.log(counts.join('\n'));
console.log(`wrote ${lines.length} Drafts to ${out}`);
