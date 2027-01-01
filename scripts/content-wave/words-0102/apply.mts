// Apply verdict-NN.tsv (and syn-NN.tsv) to the held Drafts: fix = editDraft, drop = withdrawDrafts. `--write` writes; without it only prints.
//   cd tools/content && npx tsx ../../scripts/content-wave/words-0102/apply.mts <NN,NN,...> [--write]
import { existsSync, readFileSync, appendFileSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { fileURLToPath } from 'node:url';
const HERE = fileURLToPath(new URL('.', import.meta.url)), R = fileURLToPath(new URL('../../../', import.meta.url)), C = HERE + 'check/';
const { apiFromEnv, refusalLines } = await import(R + 'tools/content/src/api.ts');
if (existsSync(R + '.env')) for (const [k, v] of Object.entries(parseEnv(readFileSync(R + '.env', 'utf8')))) if (/^SLOVO_(AGENT_TOKEN|API_URL)$/.test(k)) process.env[k] ??= v as string;
const api = apiFromEnv(console.error)!, write = process.argv.includes('--write');
const drops0 = (got: Row[], id: string) => got.some((r) => r.id === id && r.verdict === 'drop');
type Row = { id: string; lemma: string; verdict: string; field: string; text: string };
const rows: Row[] = [], batchOf = new Map<string, string>();
for (const n of process.argv[2]!.split(',')) {
  const part = JSON.parse(readFileSync(`${C}part-${n}.json`, 'utf8')); for (const w of part) batchOf.set(w.recordId, w.batchId);
  const got = [`verdict-${n}.tsv`, `syn-${n}.tsv`].filter((f) => existsSync(C + f)).flatMap((f) => readFileSync(C + f, 'utf8').split('\n').filter(Boolean).map((l) => { const [id, lemma, verdict, field, text] = l.split('\t'); return { id: id!, lemma: lemma!, verdict: verdict!, field: field ?? '', text: text ?? '' }; }));
  const judged = new Set(got.map((r) => r.id)); for (const w of part) if (!judged.has(w.recordId)) console.log('NOT JUDGED', n, w.recordId, w.lemma);
  for (const r of got) if (!batchOf.has(r.id)) throw new Error(`unknown record ${r.id}`);
  for (const w of part) if ((w.synonyms?.length ?? 0) > 4 && !drops0(got, w.recordId) && !got.some((r) => r.id === w.recordId && r.field === 'syn')) console.log('OVER 4 SYNONYMS', n, w.lemma);
  rows.push(...got.filter((r) => r.verdict !== 'ok'));
}
const drops = new Map(rows.filter((r) => r.verdict === 'drop').map((r) => [r.id, r]));
const fixes = new Map<string, Row[]>(); for (const r of rows) if (r.verdict === 'fix' && !drops.has(r.id)) fixes.set(r.id, [...(fixes.get(r.id) ?? []), r]);
const records = new Map<string, any>();
// Another Агент's Batch answers NOT_FOUND to a withdrawal: its records are named for the owner and left as they are.
const foreign = new Set((await api.admin.contentQueue.batches({ editionId: 'uk' })).batches.filter((b: any) => b.author !== (process.env['WAVE_AUTHOR'] ?? 'cloud-content')).map((b: any) => b.id));
for (const m of [drops, fixes] as Map<string, unknown>[]) for (const id of [...m.keys()]) if (foreign.has(batchOf.get(id)!)) { console.log('NOT OURS', id, rows.filter((r) => r.id === id).map((r) => [r.lemma, r.verdict, r.field].join(' ')).join('; ')); m.delete(id); }
for (const b of new Set([...drops.keys(), ...fixes.keys()].map((i) => batchOf.get(i)!))) for (const r of (await api.admin.contentQueue.batchRecords({ batchId: b })).records) if (r.outcome === 'held') records.set(r.id, r);
const todo: { id: string; batchId: string; lemma: string; fields: any }[] = [];
let edited = 0, failed = 0;
for (const [id, list] of fixes) {
  const rec = records.get(id); if (!rec) { console.log('no longer held', id, list[0]!.lemma); continue; }
  const f = structuredClone(rec.fields), del: [string, number][] = [];
  for (const { field, text } of list) {
    const value = text.split(' // ')[0]!.trim(), [k, n] = field.split(':'), i = Number(n) - 1;
    if (k === 'def') f.primaryDefinition = value;
    else if (k === 'syn') {
      const kept = value === '-' ? [] : value.split(',').map((s) => s.trim()); const odd = kept.filter((s) => !(f.synonyms ?? []).includes(s));
      if (odd.length > 0 || kept.length > 4) throw new Error(`${id} ${list[0]!.lemma}: synonyms not in its list or over 4: ${odd.join()}`);
      f.synonyms = kept;
    }
    else {
      const key = { extra: 'extraDefinitions', example: 'examples', pool: 'distractorIds' }[k!]; if (!key || f[key]?.[i] === undefined) throw new Error(`${id} ${field}: no such field`);
      if (value === '-') del.push([key, i]); else if (k === 'extra') f[key][i] = value; else if (k === 'example') f[key][i] = f[key][i].author ? { ...f[key][i], text: value } : { text: value }; else throw new Error(`${id}: ${field}`);
    }
  }
  for (const [key, i] of del.sort((a, b) => b[1] - a[1])) f[key].splice(i, 1);
  for (const key of ['extraDefinitions']) if (f[key]?.length === 0) delete f[key];
  if ((f.distractorIds?.length ?? 0) < 3) { delete f.distractorIds; delete f.distractorsCheckedOn; } // forms.mts writes it a new pool
  const counts = `examples ${f.examples.length}, pool ${f.distractorIds?.length ?? 0}, synonyms ${f.synonyms?.length ?? 0}`;
  if (!write) { console.log('FIX', list[0]!.lemma, list.map((r) => r.field).join(), '→', counts); continue; }
  // An Агент may not edit a Draft (editDraft is the Admin's): it is withdrawn and created again in a new held Batch.
  const { id: _i, kind: _k, retired: _r, ...rest } = f;
  todo.push({ id, batchId: batchOf.get(id)!, lemma: f.lemma, fields: Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== null && !(Array.isArray(v) && v.length === 0))) });
}
if (todo.length > 0) {
  const at = Date.now(); writeFileSync(`${C}backup-${process.argv[2]!.replaceAll(',', '_')}-${at}.json`, JSON.stringify(todo, null, 1));
  const batchId = (await api.admin.content.openBatch({ editionId: 'uk', description: `words-0102 ${process.env['WAVE_LIST'] ?? ''} checked: parts ${process.argv[2]}` })).batchId; console.log('new batch', batchId);
  for (const w of todo) {
    const gone = await api.admin.contentQueue.withdrawDrafts({ batchId: w.batchId, records: [{ kind: 'word', id: w.id }], reason: 'Виправлено після перевірки: іде новою пачкою' });
    if (gone.returned.length === 0) { console.log('not held any more', w.lemma); continue; }
    try { await api.admin.content.create({ editionId: 'uk', kind: 'word', batchId, fields: w.fields }); edited++; }
    catch (e) {
      failed++; console.log('FAILED', w.lemma, refusalLines(w.id, e).join(' | ')); appendFileSync(`${C}failed.jsonl`, JSON.stringify(w) + '\n');
      if (failed >= 5) { console.log('too many failures, stop: the withdrawn ones are in failed.jsonl'); process.exit(1); }
    }
  }
}
const byBatch = new Map<string, Row[]>(); for (const r of drops.values()) if (records.has(r.id)) { const b = batchOf.get(r.id)!; byBatch.set(b, [...(byBatch.get(b) ?? []), r]); }
let withdrawn = 0;
for (const [batchId, list] of byBatch) {
  if (!write) { for (const r of list) console.log('DROP', r.lemma, r.text); continue; }
  const a = await api.admin.contentQueue.withdrawDrafts({ batchId, records: list.map((r) => ({ kind: 'word', id: r.id })), reason: 'words-0102 check: ' + list.map((r) => r.lemma).join(', ') });
  withdrawn += a.returned.length;
}
console.log({ edited, failed, withdrawn }); if (write) appendFileSync(C + 'apply.log', `${new Date().toISOString()} ${process.argv[2]} ${JSON.stringify({ edited, failed, withdrawn })}\n`);
