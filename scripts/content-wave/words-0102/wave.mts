/**
 * The Word conveyor over one graded list (list-<x>.tsv), rarity 1–5, each Word held with its own Distractor pool.
 *   cd tools/content && npx tsx ../../scripts/content-wave/words-0102/wave.mts <list letter> <target> [chunk]
 * The same command resumes. Publishes nothing. This branch is never merged.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
const HERE = fileURLToPath(new URL('.', import.meta.url)), ROOT = fileURLToPath(new URL('../../../', import.meta.url)), C = ROOT + 'tools/content/src/';
const req = createRequire(ROOT + 'tools/content/package.json');
const dep = (n: string) => import(pathToFileURL(req.resolve(n)).href);
const { ORPCError } = await dep('@slovo/contracts/api');
const { WordSchema } = await dep('@slovo/contracts');
const { EDITIONS_DIR, openEditionWithSnapshot } = await dep('@slovo/language-pack/edition');
const openWith = (snapshot: any) => openEditionWithSnapshot(EDITIONS_DIR, 'uk', snapshot);
const core = await dep('@slovo/core');
const S = await dep('@slovo/sourcing');
const { conveyWords, countRequests, noPrefilter } = await import(C + 'conveyor.ts');
const { subscriptionModel } = await import(C + 'backends.ts');
const { apiFromEnv } = await import(C + 'api.ts');
const { openedEdition } = await import(C + 'cli-shared.ts');
const { readDraftFiles } = await import(C + 'input.ts');
const P = await import(C + 'write-pools.ts');
const { heldWordLemmas: heldLemmas } = await import(C + 'dedupe.ts');

// WAVE_MAX_RARITY=5 (24.12) opens the wave to rarity 4–5; the default of this wave.
const maxRarity = Number(process.env['WAVE_MAX_RARITY'] ?? 5);
const [letter, targetText, chunkText] = process.argv.slice(2) as string[];
delete process.env['ANTHROPIC_API_KEY'];
if (existsSync(ROOT + '.env')) for (const [k, v] of Object.entries(parseEnv(readFileSync(ROOT + '.env', 'utf8')))) if (/^SLOVO_(AGENT_TOKEN|API_URL)$/.test(k)) process.env[k] ??= v;
const log = (l: string) => console.log(new Date().toTimeString().slice(0, 8), l);
const api = apiFromEnv(log);
const edition = openedEdition('uk');
if (api === undefined || typeof edition === 'number') process.exit(2);
const comparison = core.inEffectWithoutRules(core.loadShippedEdition(JSON.parse(readFileSync(edition.path('config'), 'utf8'))));
const reviewDir = ROOT + 'tools/sourcing/review/conveyor/';
mkdirSync(reviewDir, { recursive: true });
const opus = subscriptionModel('claude-opus-5-6');
const { OBVIOUS_SYSTEM } = await import(C + 'checks.ts');
const EASY_SYSTEM = 'Ти редактор застосунку про українські слова: картка слова й гра «що означає слово». Власник хоче більше простих і знайомих слів, бо рідкісних уже забагато. Слово пасує, якщо його значення цікаво чи корисно пояснити: назви речей, тварин, рослин, явищ, культурні й загальнонаукові поняття, які знає освічена людина (карусель, фараон, амеба, планетарій, сонет, нокаут), риси вдачі, почуття, дії, книжні слова. Знайомість слова не вада. ' +
  'Не пасують лише: найбуденніші слова, де нема чого пояснювати (стіл, купити, смикати); вузькі фахові терміни; канцеляризми; порожні механічні похідні; слова рідкості 1–2, яких більшість не знає; лайка, сексуальне, радянське, росіянізми, назви національностей, імена, варіанти написання. У сумніві слово пасує. Відповідай лише JSON, кожну причину одним коротким реченням.';
// The conveyor's obvious check, turned round: true drops what is not an easy, seldom used Word.
const writer = { ...opus, complete: (call: any) => opus.complete(call.system === OBVIOUS_SYSTEM ? { ...call, system: EASY_SYSTEM, prompt: call.prompt.replace(/^[^\n]*/, 'Для кожного слова скажи, чи воно НЕ пасує застосунку (obvious: true), чи пасує (obvious: false).') } : call) };
const solver = subscriptionModel('claude-sonnet-5-6');

type Row = { lemma: string; rarity: number; pos: string; zipf: string; grade: number };
const graded: Row[] = readFileSync(`${HERE}list-${letter}.tsv`, 'utf8').split('\n').filter(Boolean).map((l) => { const [lemma, rarity, pos, zipf, grade] = l.split('\t') as string[]; return { lemma: lemma!, rarity: Number(rarity), pos: pos!, zipf: zipf!, grade: Number(grade) }; });

// The live Words, read once: the only Words a pool may name.
const live = (await api.content.snapshot({ editionId: 'uk' })).words.flatMap((w: unknown) => { const p = WordSchema.safeParse(w); return p.success && !p.data.retired ? [p.data] : []; });
const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Kyiv' });
// Every option of a pool shares the asked Word's form: gender, number, aspect, ending (owner, 01.01).
const tail = (l: string) => { const s = l.toLowerCase(); if (/(ння|ття|ззя|ддя|лля|сся|ччя|жжя)$/.test(s)) return 'ння'; const c = s.at(-1)!; return /[ая]/.test(c) ? 'а' : /[ое]/.test(c) ? 'о' : /[иії]/.test(c) ? 'и' : /[ую]/.test(c) ? 'у' : 'C'; };
const fits = (a: any, c: any): boolean => {
  if (a.partOfSpeech !== c.partOfSpeech) return false;
  if (a.partOfSpeech === 'noun') return a.gender === 'common' ? tail(c.lemma) === 'а' && c.gender !== 'neuter' && c.gender !== 'plural-only' : a.gender === c.gender && tail(a.lemma) === tail(c.lemma);
  if (a.partOfSpeech === 'verb') return (a.aspect === c.aspect || a.aspect === 'both' || c.aspect === 'both') && /с[яь]$/.test(a.lemma) === /с[яь]$/.test(c.lemma);
  if (a.partOfSpeech === 'adjective') return a.lemma.at(-1) === c.lemma.at(-1);
  return true;
};
const fitting = new Map<string, any[]>(), livePool = (asked: any) => live.filter((w: any) => w.rarity <= (asked.rarity >= 4 ? 5 : 3)); // a hard Word stands among hard ones, or it gives itself away
const seeded = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const key = (f: any) => `${f.lemma}\n${f.primaryDefinition}`;

// The rewriter sometimes leaves out a Definition's full stop; the Core then finds no Distractor that ends alike.
const stopped = (t: string) => (/[.!?…]$/.test(t.trim()) ? t.trim() : `${t.trim()}.`);
const ended = (f: any) => ({ ...f, primaryDefinition: stopped(f.primaryDefinition), ...(f.extraDefinitions ? { extraDefinitions: f.extraDefinitions.map(stopped) } : {}) });
/** The pools of every draft in the chunk that holds this one, written once and kept in the chunk's pools.json. */
async function poolOf(fields: any): Promise<{ ids?: string[]; why?: string }> {
  const run = readdirSync(reviewDir).filter((n) => /^\d{8}-/.test(n)).sort().at(-1)!;
  for (const chunk of readdirSync(join(reviewDir, run)).filter((n) => n.startsWith('chunk-'))) {
    const folder = join(reviewDir, run, chunk, 'words/drafts');
    if (!existsSync(folder)) continue;
    const read = readDraftFiles(folder);
    if (!read.ok || !read.drafts.some((d: any) => key(d.draft) === key(fields))) continue;
    const file = join(reviewDir, run, chunk, 'pools.json');
    const kept: Record<string, { ids?: string[]; why?: string }> = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
    const words = read.drafts.flatMap((d: any) => { const p = WordSchema.safeParse(ended(d.draft)); return p.success ? [p.data] : []; });
    for (let attempt = 0; attempt < 2; attempt++) {
      const todo = words.filter((w: any) => kept[key(w)] === undefined);
      if (todo.length === 0) break;
      const results = await P.writePools(todo, {
        writer: P.poolWriterOn(writer), solver: P.poolSolverOn(solver), concurrency: 4, group: 6,
        candidates: (asked: any, skip: number, count: number) => {
          const k = key(asked); if (!fitting.has(k)) fitting.set(k, core.poolCandidates({ asked, entries: [...livePool(asked), asked], edition: comparison, random: { next: seeded(1) }, skip: 0, count: 100000 }).filter((c: any) => fits(asked, c)));
          return fitting.get(k)!.slice(skip, skip + count);
        },
      });
      for (const r of results) {
        if (r.verdict === 'error') { log(`pool error ${r.asked.lemma}: ${r.problem}`); if (/\blimit\b/i.test(r.problem)) throw new Error(`the subscription limit: ${r.problem}`); }
        else kept[key(r.asked)] = r.verdict === 'pass' ? { ids: r.pool.map((e: any) => e.id) } : { why: `only ${r.pool.length} good Distractor(s)` };
      }
      writeFileSync(file, JSON.stringify(kept, null, 1));
    }
    log(`${chunk}: pools ${Object.values(kept).filter((k) => k.ids).length} of ${words.length}`);
    return kept[key(ended(fields))] ?? { why: 'the pool models gave an error twice' };
  }
  return { why: 'its draft was not found' };
}
const refuse = (message: string) => new ORPCError('REFUSED', { status: 422, message, data: { refusals: [{ rule: 'wave', message }] } });
// 50 MB a read, three reads a chunk, ten sessions: one read serves 20 minutes (the queue's Lemmas are read apart, always fresh).
let kept: { at: number; value: Promise<any> } | undefined;
const snapshotOnce = (i: any) => { if (kept === undefined || Date.now() - kept.at > 20 * 60_000) { const mine = { at: Date.now(), value: api.content.snapshot(i) }; kept = mine; mine.value.catch(() => { if (kept === mine) kept = undefined; }); } return kept.value; };
const wrapped = {
  content: { snapshot: snapshotOnce },
  admin: {
    contentQueue: api.admin.contentQueue,
    content: {
      openBatch: (i: any) => api.admin.content.openBatch({ ...i, description: `words-0102 ${letter}: ${i.description ?? ''}` }),
      create: async (i: any) => {
        if (i.fields.rarity > maxRarity) throw refuse(`rarity ${i.fields.rarity}, the wave takes 1–${maxRarity}`);
        const pool = await poolOf(i.fields);
        if (pool.ids === undefined) throw refuse(`no Distractor pool: ${pool.why}`);
        return api.admin.content.create({ ...i, fields: { ...ended(i.fields), distractorIds: pool.ids, distractorsCheckedOn: today } });
      },
    },
  },
};

const counted = countRequests(S.fetchPage);
const sources = await S.conveyorSources({ cacheDir: S.defaultCacheDir(), download: S.fetchBytes, fetch: counted.fetch, clock: S.systemClock, minIntervalMs: S.POLITE_INTERVAL_MS, log });
// A СУМ-11 article that only points on is read with the target's Definition.
const refs = (await import('./wave-refs.mts')).withRefs(sources.sumArticle);
const L = ROOT + 'tools/sourcing/src/';
const sourceWithRefs = async () => {
  const LS = await import(L + 'lemma-sources.ts'), { zipfOf } = await import(L + 'wordfreq.ts'), { cachedHrinchenko } = await import(L + 'hrinchenko.ts');
  const from = { cacheDir: S.defaultCacheDir(), download: S.fetchBytes, log };
  const frequencies = await LS.loadWordfreq(from), plug = await LS.loadPlugIndex(from), suggest = S.formSuggester(sources.headwords);
  const hrinchenko = cachedHrinchenko(from.cacheDir) ?? new Map();
  return ({ list, outDir, snapshot }: any) => S.sourceWords({
    edition: openWith(snapshot), outDir, cacheDir: from.cacheDir, fetch: counted.fetch, clock: S.systemClock, random: Math.random,
    minIntervalMs: S.POLITE_INTERVAL_MS, log, lemmaList: list, hrinchenko, zipf: (l: string) => zipfOf(frequencies, l), sumArticle: refs,
    aspectOf: (lemma: string) => { const f = suggest({ lemma, partOfSpeech: 'verb' }); return 'aspect' in f ? f.aspect : undefined; },
    grac: 'on', ...(plug === undefined ? {} : { plug }),
  });
};
const source = await sourceWithRefs();
let stop = false;
process.on('SIGINT', () => { stop = true; log('stopping after this stage'); });
process.on('SIGTERM', () => { stop = true; log('stopping after this stage'); });
if (process.env['WAVE_DRY'] !== undefined) {
  const out = process.env['WAVE_DRY'], list = graded.slice(0, Number(chunkText ?? 12)).map((r) => `${r.lemma} ? ${r.rarity}`).join('\n');
  await source({ list, outDir: out, snapshot: await api.content.snapshot({ editionId: 'uk' }) });
  process.exit(0);
}
const plain = (l: string) => l.normalize('NFD').replace(/́/g, '').normalize('NFC').toLowerCase();
const result = await conveyWords({
  editionId: 'uk', target: Number(targetText), chunk: Number(chunkText ?? 30), rounds: 2, pos: undefined, rarity: '1:1,2:1,3:1,4:1,5:1', reviewDir,
  ports: {
    clock: S.systemClock, fetch: counted.fetch, requests: counted.counts, cacheDir: S.defaultCacheDir(), minIntervalMs: S.POLITE_INTERVAL_MS,
    // The conveyor's own obvious check stays on: a second, stricter model reads the graded list.
    model: writer,
    api: wrapped,
    edition: { config: edition.config, games: comparison, suggest: S.formSuggester(sources.headwords) },
    pick: async ({ count, exclude, snapshot }: any) => {
      const salvage = process.env['SALVAGE'], offered = `${salvage}.offered`;
      const only = salvage === undefined ? undefined : new Set(readFileSync(salvage, 'utf8').split(/\s+/).filter(Boolean).map(plain));
      const out = new Set([...(only === undefined ? exclude : [...(await heldLemmas(api, 'uk')), ...(existsSync(offered) ? readFileSync(offered, 'utf8').split(/\s+/) : [])]), ...snapshot.words.map((w: any) => w.lemma)].map(plain));
      const lines = graded.filter((r) => only === undefined || only.has(plain(r.lemma))).filter((r) => !out.has(plain(r.lemma))).slice(0, count).map((r) => `${r.lemma} ? ${r.rarity} # ${r.pos}, Zipf ${r.zipf}, grade ${r.grade}`);
      if (only !== undefined) writeFileSync(offered, [...(existsSync(offered) ? [readFileSync(offered, 'utf8')] : []), ...lines.map((l) => l.split(' ')[0])].join('\n'));
      return { ok: true, list: lines.join('\n') };
    },
    prefilter: noPrefilter,
    source, sumArticle: refs, log, stopRequested: () => stop,
  },
});
log(JSON.stringify(result));
process.exit(result.outcome === 'done' ? 0 : 1);
