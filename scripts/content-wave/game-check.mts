// Builds the real Word Meaning and Guess Word options for the held Drafts of
// the given batches against the live snapshot (wave #2640). Run from tools/content:
//   npx tsx ../../scripts/content-wave/game-check.mts <out.md> <batch id>...
// with SLOVO_API_URL and SLOVO_AGENT_TOKEN of the Агент that wrote the batches.
import { readFileSync, writeFileSync } from 'node:fs';
import { apiFromEnv } from '../../tools/content/src/api.ts';
import { createTextComparison } from '../../packages/core/src/text/text-comparison.ts';
import { wordMeaningRound } from '../../packages/core/src/game/word-meaning.ts';
import { areSynonyms } from '../../packages/core/src/game/guess-word.ts';
import { distractorOrder } from '../../packages/core/src/game/distractors/index.ts';
import { loadEdition } from '../../packages/core/src/edition/edition.ts';

const [out, ...batchIds] = process.argv.slice(2);
const api: any = apiFromEnv(console.error);
const edition = loadEdition(JSON.parse(readFileSync(new URL('../../editions/uk/edition.json', import.meta.url), 'utf8')));
const comparison = createTextComparison(edition);
const snapshot: any = await api.content.snapshot({ editionId: 'uk' });
const live = snapshot.words.filter((w: any) => !w.retired);
const drafts: any[] = [];
for (const batchId of batchIds) {
  const { records } = await api.admin.contentQueue.batchRecords({ batchId });
  for (const r of records) if (r.kind === 'word' && r.change === 'added') drafts.push({ extraDefinitions: [], examples: [], synonyms: [], antonyms: [], registers: [], correctionIds: [], retired: false, ...r.fields, id: r.id, batch: batchId.slice(0, 8) });
}
const eligible = [...live, ...drafts];
const seeded = (seed: number) => ({ next: () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; } });
const textOf = (o: any) => o.text ?? o.shown ?? o.label ?? JSON.stringify(o).slice(0, 60);
const lines = [`# Game check, ${drafts.length} Drafts`, ''];
for (const answer of drafts.sort((a, b) => a.lemma.localeCompare(b.lemma, 'uk'))) {
  const others = eligible.filter((w: any) => w.id !== answer.id && !comparison.same(w.lemma, answer.lemma, 'typedAnswer') && !areSynonyms(comparison, answer, w));
  const lemmas: string[] = [];
  for (const w of distractorOrder(answer, others, seeded(7), comparison) as Iterable<any>) { if (!lemmas.includes(w.lemma)) lemmas.push(w.lemma); if (lemmas.length === 3) break; }
  const meaning: any = wordMeaningRound({ answer, eligible, random: seeded(7), comparison });
  const options = (meaning?.options ?? []).map(textOf).filter((t: string) => t !== answer.primaryDefinition);
  lines.push(`## ${answer.lemma} [${answer.partOfSpeech}/${answer.gender ?? answer.aspect ?? '-'}] ${answer.id} (${answer.batch})`);
  lines.push(`- Definition: ${answer.primaryDefinition} (${answer.primaryDefinition.length})`);
  lines.push(`- synonyms: ${(answer.synonyms ?? []).join(', ') || 'НЕМАЄ'}`);
  lines.push(`- слово: ${lemmas.join(' · ') || 'НЕМАЄ'}`);
  lines.push(`- значення: ${options.join(' | ') || 'НЕ ПИТАЄТЬСЯ'}`, '');
}
writeFileSync(out, lines.join('\n'));
console.log(`wrote ${drafts.length} Drafts to ${out}`);
