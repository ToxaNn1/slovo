// The check of the parts dump.mts wrote, by a model that did not write the texts, 10 Words a question: part-NN.json -> verdict-NN.tsv.
//   cd tools/content && npx tsx ../../scripts/content-wave/words-0101/check.mts [NN,NN]   (resumable; then apply.mts)
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'; import { fileURLToPath } from 'node:url';
const HERE = fileURLToPath(new URL('.', import.meta.url)), C = HERE + 'check/'; delete process.env['ANTHROPIC_API_KEY'];
const { subscriptionModel } = await import('../../../tools/content/src/backends.ts'); const model = subscriptionModel('claude-opus-5-6');
const brief = readFileSync(HERE + 'BRIEF.md', 'utf8').replace(/^Read EVERY record[^\n]*\n/m, 'Judge EVERY record, by your own knowledge of Ukrainian (DEF main Definition, + further senses, EX Examples, SYN synonyms, ETY etymology, P the wrong answers of the quiz).\n').replace(/\nWrite `verdict-NN\.tsv`[\s\S]*$/, '');
const system = `${brief}\nAnswer with JSON only: {"records":[{"id":"w_…","verdict":"ok"|"fix"|"drop","reason":"<Ukrainian, short, for a drop>","fixes":[{"field":"def"|"extra:<n>"|"example:<n>"|"pool:<n>"|"syn","text":"<the full new text; - deletes an extra, an example or a pool option; for syn the kept ones, comma-separated, copied exactly, or ->"}]}]}, one for every record, in order. fix is for small certain corrections. Doubtful stays = drop.`;
const schema = { type: 'object' };
const only = process.argv[2]?.split(','); const parts = readdirSync(C).flatMap((f) => /^part-(\d+)\.json$/.exec(f)?.[1] ?? []).filter((n) => (only === undefined || only.includes(n)) && !existsSync(`${C}verdict-${n}.tsv`));
const jobs = parts.flatMap((n) => { const rows: any[] = JSON.parse(readFileSync(`${C}part-${n}.json`, 'utf8')), text = readFileSync(`${C}part-${n}.txt`, 'utf8').split(/\n\n(?=## )/); return Array.from({ length: Math.ceil(rows.length / 10) }, (_, i) => ({ n, i, rows: rows.slice(i * 10, i * 10 + 10), text: text.slice(i * 10, i * 10 + 10).join('\n\n') })); });
const out = new Map<string, string[]>(); const failed: string[] = []; const clean = (t: string) => t.replace(/[\t\n]+/g, ' ').trim();
const run = async (j: (typeof jobs)[number]) => {
  for (let t = 0; t < 3; t++) try {
    const a = JSON.parse(/\{[\s\S]*\}/.exec((await model.complete({ system, prompt: j.text, schema })).text)![0]); const got = new Map<string, any>(a.records.map((r: any) => [r.id, r]));
    if (!j.rows.every((w) => got.has(w.recordId))) throw new Error('a record is missing');
    out.set(`${j.n} ${j.i}`, j.rows.flatMap((w) => {
      const r = got.get(w.recordId), head = `${w.recordId}\t${w.lemma}`; if (r.verdict === 'drop') return [`${head}\tdrop\t\t${clean(r.reason ?? '')}`];
      const syn: string[] = w.synonyms ?? []; const fixes = new Map<string, string>();
      for (const { field, text } of r.fixes ?? []) { const [k, n] = String(field).split(':'), at = Number(n) - 1; const has = { def: true, syn: true, extra: w.extra?.[at] !== undefined, example: w.examples?.[at] !== undefined, pool: w.pool?.[at] !== undefined }[k!]; const v = clean(String(text)); if (!has || v === '' || (k === 'pool' && v !== '-') || (k === 'def' && v === '-')) continue; if (k === 'example' && v !== '-' && w.examples[at].author) continue; fixes.set(field, v); }
      if (fixes.has('syn') || syn.length > 4) { const kept = (fixes.get('syn') ?? '-').split(',').map((s) => s.trim()).filter((s) => syn.includes(s)).slice(0, 4); fixes.set('syn', kept.join(', ') || '-'); }
      return fixes.size === 0 ? [`${head}\tok\t\t`] : [...fixes].map(([f, v]) => `${head}\tfix\t${f}\t${v}`);
    })); return;
  } catch (e) { if (t === 2) failed.push(`${j.n} ${j.i}: ${String(e).slice(0, 200)}`); }
};
const queue = [...jobs]; await Promise.all(Array.from({ length: 8 }, async () => { for (let j = queue.shift(); j; j = queue.shift()) await run(j); }));
for (const n of parts) { const mine = jobs.filter((j) => j.n === n); if (mine.every((j) => out.has(`${n} ${j.i}`))) { const lines = mine.flatMap((j) => out.get(`${n} ${j.i}`)!); writeFileSync(`${C}verdict-${n}.tsv`, lines.join('\n') + '\n'); console.log(n, 'ok', lines.filter((l) => l.split('\t')[2] === 'ok').length, 'fix lines', lines.filter((l) => l.split('\t')[2] === 'fix').length, 'drop', lines.filter((l) => l.split('\t')[2] === 'drop').length); } }
if (failed.length > 0) { console.log('FAILED, run again:', failed.join('\n')); process.exit(1); }
