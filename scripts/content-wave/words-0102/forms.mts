// Held words-0102 Words: keep only pool options of the asked Word's form; fewer than 3 left: write a new pool from fitting Words only.
//   cd tools/content && npx tsx ../../scripts/content-wave/words-0102/forms.mts [--models] [--write]
import { readFileSync, writeFileSync, existsSync } from 'node:fs'; import { parseEnv } from 'node:util'; import { createRequire } from 'node:module'; import { fileURLToPath, pathToFileURL } from 'node:url';
const HERE = fileURLToPath(new URL('.', import.meta.url)), R = fileURLToPath(new URL('../../../', import.meta.url)), O = HERE + 'check/', AUTHOR = process.env['WAVE_AUTHOR'] ?? 'cloud-content', C = R + 'tools/content/src/';
const req = createRequire(R + 'tools/content/package.json'), dep = (n: string) => import(pathToFileURL(req.resolve(n)).href);
const { apiFromEnv, refusalLines } = await import(C + 'api.ts'); const P = await import(C + 'write-pools.ts'); const { subscriptionModel } = await import(C + 'backends.ts');
const core = await dep('@slovo/core'); const { WordSchema } = await dep('@slovo/contracts'); const { openedEdition } = await import(C + 'cli-shared.ts');
if (existsSync(R + '.env')) for (const [k, v] of Object.entries(parseEnv(readFileSync(R + '.env', 'utf8')))) if (/^SLOVO_(AGENT_TOKEN|API_URL)$/.test(k)) process.env[k] ??= v as string;
delete process.env['ANTHROPIC_API_KEY'];
const LIST = process.env['WAVE_LIST']; if (!LIST) throw new Error('WAVE_LIST=<letter> is needed: other sessions hold Words too');
const write = process.argv.includes('--write'), models = process.argv.includes('--models');
const api = apiFromEnv(console.error)!; const edition: any = openedEdition('uk');
const comparison = core.inEffectWithoutRules(core.loadShippedEdition(JSON.parse(readFileSync(edition.path('config'), 'utf8'))));
const live: any[] = (await api.content.snapshot({ editionId: 'uk' })).words.flatMap((w: unknown) => { const p = WordSchema.safeParse(w); return p.success && !p.data.retired ? [p.data] : []; });
const by = new Map(live.map((w) => [w.id, w]));
const tail = (l: string) => { const s = l.toLowerCase(); if (/(ння|ття|ззя|ддя|лля|сся|ччя|жжя|ччя)$/.test(s)) return 'ння'; const c = s.at(-1)!; return /[ая]/.test(c) ? 'а' : /[ое]/.test(c) ? 'о' : /[иії]/.test(c) ? 'и' : /[ую]/.test(c) ? 'у' : 'C'; };
export const fits = (a: any, c: any): boolean => {
  if (a.partOfSpeech !== c.partOfSpeech) return false;
  if (a.partOfSpeech === 'noun') return a.gender === 'common' ? tail(c.lemma) === 'а' && c.gender !== 'neuter' && c.gender !== 'plural-only' : a.gender === c.gender && tail(a.lemma) === tail(c.lemma);
  if (a.partOfSpeech === 'verb') return (a.aspect === c.aspect || a.aspect === 'both' || c.aspect === 'both') && /с[яь]$/.test(a.lemma) === /с[яь]$/.test(c.lemma);
  if (a.partOfSpeech === 'adjective') return a.lemma.at(-1) === c.lemma.at(-1);
  return true;
};
const seeded = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const { batches } = await api.admin.contentQueue.batches({ editionId: 'uk' }); const held: any[] = [];
for (const b of batches) if (b.author === AUTHOR && new RegExp(`^words-0102 ${LIST}[ :]`).test(b.description ?? '')) for (const r of (await api.admin.contentQueue.batchRecords({ batchId: b.id })).records as any[]) if (r.outcome === 'held' && r.kind === 'word') held.push({ id: r.id, batchId: b.id, f: r.fields });
const todo: any[] = [], rewrite: any[] = []; let fine = 0;
for (const h of held) { const now = h.f.distractorIds ?? [], good = now.filter((i: string) => by.has(i) && fits(h.f, by.get(i))); if (good.length === now.length && good.length >= 3) fine++; else if (good.length >= 3) todo.push({ ...h, ids: good }); else rewrite.push(h); }
console.log({ held: held.length, fine, cut: todo.length, rewrite: rewrite.length }); console.log('rewrite:', rewrite.map((h) => h.f.lemma).join(', '));
const lem = new Map<string, any[]>(); for (const h of held) lem.set(h.f.lemma, [...(lem.get(h.f.lemma) ?? []), h]); for (const [l, x] of lem) if (x.length > 1) console.log('TWICE', l, x.map((h) => `${h.id}: ${h.f.primaryDefinition}`).join(' | '));
const bare = (f: any) => Object.fromEntries(Object.entries(f).filter(([k, v]) => !['id', 'kind', 'retired'].includes(k) && v !== null && !(Array.isArray(v) && v.length === 0)));
const none: any[] = [], cacheFile = O + 'newpools.json', cache: Record<string, string[] | null> = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, 'utf8')) : {};
if (models && rewrite.length > 0) {
  const pool = (a: any) => live.filter((w) => w.rarity <= (a.rarity >= 4 ? 5 : 3)), words = rewrite.filter((h) => cache[h.id] === undefined).map((h) => WordSchema.parse({ ...bare(h.f), id: h.id, kind: 'word', retired: false, distractorIds: undefined }));
  const fitting = new Map<string, any[]>(); const listOf = (a: any) => { let l = fitting.get(a.id); if (!l) fitting.set(a.id, (l = core.poolCandidates({ asked: a, entries: [...pool(a), a], edition: comparison, random: { next: seeded(1) }, skip: 0, count: 100000 }).filter((c: any) => fits(a, c)))); return l!; };
  for (let t = 0; t < 2; t++) { const left = words.filter((w: any) => !cache[w.id]); if (left.length === 0) break;
    for (const r of await P.writePools(left, { writer: P.poolWriterOn(subscriptionModel('claude-opus-5-6')), solver: P.poolSolverOn(subscriptionModel('claude-sonnet-5-6')), concurrency: 6, group: 6, candidates: (a: any, skip: number, count: number) => listOf(a).slice(skip, skip + count) })) cache[r.asked.id] = r.verdict === 'pass' ? r.pool.map((e: any) => e.id) : null;
    writeFileSync(cacheFile, JSON.stringify(cache)); }
}
for (const h of rewrite) { const ids = cache[h.id]; if (ids) todo.push({ ...h, ids }); else if (ids === null) none.push(h); }
if (models || write) console.log({ toWrite: todo.length, noPool: none.map((h) => h.f.lemma) });
if (models) for (const h of todo.filter((t) => cache[t.id]).slice(0, 12)) console.log(h.f.lemma, '→', h.ids.map((i: string) => by.get(i)!.lemma).join(', '));
if (write) {
  writeFileSync(`${O}backup-pools-${Date.now()}.json`, JSON.stringify([...todo, ...none])); let ok = 0, bad = 0;
  const why = 'Вирівняно форми варіантів: іде новою пачкою'; const groups = Array.from({ length: Math.ceil(todo.length / 50) }, (_, i) => todo.slice(i * 50, i * 50 + 50));
  const put = async (g: any[], n: number) => { const { batchId } = await api.admin.content.openBatch({ editionId: 'uk', description: `words-0102 ${LIST} forms: ${n + 1}` });
    for (const h of g) { const fields = { ...bare(h.f), distractorIds: h.ids };
      const gone = await api.admin.contentQueue.withdrawDrafts({ batchId: h.batchId, records: [{ kind: 'word', id: h.id }], reason: why }); if (gone.returned.length === 0) continue;
      try { await api.admin.content.create({ editionId: 'uk', kind: 'word', batchId, fields }); ok++; } catch (e) { bad++; console.log('FAILED', h.f.lemma, refusalLines(h.id, e).join(' | ')); if (bad > 5) throw new Error('too many failures, see the backup'); } } };
  for (let i = 0; i < groups.length; i += 4) await Promise.all(groups.slice(i, i + 4).map((g, j) => put(g, i + j)));
  for (const h of none) await api.admin.contentQueue.withdrawDrafts({ batchId: h.batchId, records: [{ kind: 'word', id: h.id }], reason: 'Немає трьох варіантів потрібної форми' });
  console.log({ ok, bad, dropped: none.length });
}
