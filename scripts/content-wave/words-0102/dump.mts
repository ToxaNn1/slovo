// Read-only: the held new Words of list <letter> with their pools in words, 50 a part, for the checking agents.
//   cd tools/content && npx tsx ../../scripts/content-wave/words-0102/dump.mts <letter>
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { fileURLToPath } from 'node:url';
const HERE = fileURLToPath(new URL('.', import.meta.url)), R = fileURLToPath(new URL('../../../', import.meta.url)), letter = process.argv[2]!, C = HERE + 'check/';
mkdirSync(C, { recursive: true });
const { apiFromEnv } = await import(R + 'tools/content/src/api.ts');
if (existsSync(R + '.env')) for (const [k, v] of Object.entries(parseEnv(readFileSync(R + '.env', 'utf8')))) if (/^SLOVO_(AGENT_TOKEN|API_URL)$/.test(k)) process.env[k] ??= v as string;
const api = apiFromEnv(console.error);
const snap: any = await api!.content.snapshot({ editionId: 'uk' });
const byId = new Map<string, any>((snap.words ?? snap).map((w: any) => [w.id, w]));
const { batches } = await api!.admin.contentQueue.batches({ editionId: 'uk' });
const seen = new Set(readdirSync(C).filter((f) => /^part-\d+\.json$/.test(f)).flatMap((f) => JSON.parse(readFileSync(C + f, 'utf8')).map((w: any) => w.recordId)));
const rows: any[] = []; let missing = 0, keys = '';
for (const { id, description } of batches) if (description?.startsWith(`words-0102 ${letter}:`)) for (const r of (await api!.admin.contentQueue.batchRecords({ batchId: id })).records) {
  if (r.kind !== 'word' || r.outcome !== 'held' || r.change !== 'added') continue;
  keys ||= Object.keys(r).join() + ' | ' + Object.keys(r.fields).join();
  const recordId = r.recordId ?? r.entryId ?? r.id; if (seen.has(recordId)) continue;
  const f = r.fields;
  const pool = (f.distractorIds ?? []).map((i: string) => { const w = byId.get(i); if (!w) missing++; return w ? `${w.lemma}: ${w.primaryDefinition}` : `? ${i}`; });
  rows.push({ recordId, batchId: id, lemma: f.lemma, pos: f.partOfSpeech, rarity: f.rarity, def: f.primaryDefinition, extra: f.extraDefinitions, examples: f.examples, synonyms: f.synonyms, etymology: f.etymology, usage: f.usage, sources: f.sources, pool });
}
const first = readdirSync(C).filter((f) => /^part-\d+\.json$/.test(f)).length;
for (let i = 0; i * 50 < rows.length; i++) writeFileSync(`${C}part-${String(first + i + 1).padStart(2, '0')}.json`, JSON.stringify(rows.slice(i * 50, i * 50 + 50), null, 1));
console.log('new held', rows.length, 'missing pool ids', missing, keys);

for (const f of readdirSync(C).filter((n) => /^part-\d+\.json$/.test(n))) writeFileSync(C + f.replace('.json', '.txt'), JSON.parse(readFileSync(C + f, 'utf8')).map((w: any) => [
  `## ${w.recordId}  ${w.lemma}  (${w.pos}, rarity ${w.rarity})`, `DEF ${w.def}`, ...(w.extra ?? []).map((t: string, i: number) => `+${i + 1} ${t}`),
  ...(w.examples ?? []).map((e: any, i: number) => `EX${i + 1} ${e.text}${e.author ? ` [${e.author}]` : ''}`), `SYN ${(w.synonyms ?? []).join(', ')}`,
  ...(w.etymology ? [`ETY ${typeof w.etymology === 'string' ? w.etymology : JSON.stringify(w.etymology)}`] : []), ...w.pool.map((p: string, i: number) => `P${i + 1} ${p}`)].join('\n')).join('\n\n'));
