/**
 * Read-only audit of every Core Game Mode on live content (review 2026-11-30).
 *
 * Plays Games through the real Core: the live snapshot goes into the memory
 * content port, `createEntries` filters it by each Rarity Range, the real
 * `createRoundPlanner` plans each Game (seeded random, empty History, no weak
 * Entries) and every planned Round is written out for the checks in
 * `games-check.py`.
 *
 * Run from the repo root:
 *   tools/content/node_modules/.bin/tsx .review-2026-11-30/games-sim.ts <snapshot.json> <out-dir> [games]
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

import { ContentSnapshotSchema } from '../packages/contracts/src/api/content';
import { createEntries } from '../packages/core/src/entries/entries';
import { createMemoryContentPort } from '../packages/core/src/fakes/memory-content';
import { loadEdition } from '../packages/core/src/edition/edition';
import { createTextComparison } from '../packages/core/src/text/text-comparison';
import { createRoundPlanner } from '../packages/core/src/game/round-plan';
import { seededRandomOf } from '../packages/core/src/game/seeded-random';
import type { GameMode, RoundContent } from '../packages/core/src/game/game-mode';
import { guessWord } from '../packages/core/src/game/guess-word';
import { correctionMode } from '../packages/core/src/game/correction-mode';
import { stressMode } from '../packages/core/src/game/stress-mode';
import { pairsMode } from '../packages/core/src/game/pairs-mode';
import { anagramMode } from '../packages/core/src/game/anagram-mode';
import { byLettersMode } from '../packages/core/src/game/by-letters-mode';
import { typeWordMode } from '../packages/core/src/game/type-word-mode';
import { originMode } from '../packages/core/src/game/origin-mode';
import { anglicismMode } from '../packages/core/src/game/anglicism-mode';
import { idiomMeaningMode } from '../packages/core/src/game/idiom-meaning-mode';
import { buildIdiomMode } from '../packages/core/src/game/build-idiom-mode';
import { survivalMode } from '../packages/core/src/game/survival-mode';
import { timedMode } from '../packages/core/src/game/timed-mode';

const [snapshotPath, outDir, gamesArg] = process.argv.slice(2);
if (snapshotPath === undefined || outDir === undefined)
  throw new Error('usage: <snapshot> <out-dir> [games]');
const GAMES = Number(gamesArg ?? 100);

const MODES: readonly GameMode[] = [
  guessWord,
  correctionMode,
  stressMode,
  pairsMode,
  anagramMode,
  byLettersMode,
  typeWordMode,
  originMode,
  anglicismMode,
  idiomMeaningMode,
  buildIdiomMode,
  survivalMode,
  timedMode,
];

/** The guess-word family builds a Word Round from every other Word: it fails only below 3 Distractors. */
const WORD_FAMILY = new Set(['guess-word', 'survival', 'timed']);

const snapshot = ContentSnapshotSchema.parse(JSON.parse(readFileSync(snapshotPath, 'utf8')));
const editionConfig: unknown = JSON.parse(readFileSync('editions/uk/edition.json', 'utf8'));
const edition = loadEdition(editionConfig);
const comparison = createTextComparison(edition);
const content = createMemoryContentPort({
  words: snapshot.words,
  corrections: snapshot.corrections,
  idioms: snapshot.idioms,
  synonymRows: snapshot.synonymRows,
  tips: snapshot.tips,
});

const ranges: { from: 1 | 2 | 3 | 4 | 5; to: 1 | 2 | 3 | 4 | 5 }[] = [];
for (let from = 1; from <= 5; from += 1)
  for (let to = from; to <= 5; to += 1) ranges.push({ from, to } as (typeof ranges)[number]);

interface RoundRecord {
  mode: string;
  answerId: string;
  answerKind: string;
  round: number;
  content: RoundContent;
  count: number;
  ranges: string[];
}

const rounds = new Map<string, RoundRecord>();
const summary: Record<string, Record<string, unknown>> = {};
const offerStatus = (edition_: typeof edition, mode: GameMode) => mode.isOn(edition_);

const started = Date.now();
for (const range of ranges) {
  const rangeKey = `${range.from}-${range.to}`;
  const entries = createEntries({
    content,
    edition,
    choices: { mix: () => 'everything-in', rarityRange: () => range, isHidden: () => false },
  });
  for (const mode of MODES) {
    const ofKind = await entries.eligibleOfKind(mode.entryKind, mode.alsoAsks);
    const stat: Record<string, unknown> = { on: offerStatus(edition, mode) };
    summary[`${mode.id}|${rangeKey}`] = stat;
    if ('refusal' in ofKind) {
      stat.refusal = ofKind.refusal;
      continue;
    }
    const eligible = ofKind.entries;
    stat.eligible = eligible.length;
    stat.eligibleByKind = countBy(eligible.map((entry) => entry.kind));
    // Which eligible Entries the mode can ever ask: a Round built at Round 1 (6 for gaps).
    const probe = seededRandomOf(`probe/${mode.id}/${rangeKey}`);
    const notAskable: string[] = [];
    for (const answer of eligible) {
      if (WORD_FAMILY.has(mode.id) && answer.kind === 'word') continue;
      const built = mode.buildRound({
        answer,
        eligible,
        next: eligible.filter((entry) => entry !== answer).slice(0, 40),
        weakNext: new Set(),
        upTo: 15,
        round: 1,
        random: probe,
        edition,
        comparison,
      });
      if (built === undefined) notAskable.push(answer.id);
    }
    stat.notAskable = notAskable;
    const answered = new Map<string, number>();
    const refusals: Record<string, number> = {};
    let games = 0;
    for (let game = 0; game < GAMES; game += 1) {
      const random = seededRandomOf(`${mode.id}/${rangeKey}/${game}`);
      const plan = createRoundPlanner({
        history: { list: [] },
        knowledge: { weak: () => [] },
        random,
        edition,
        comparison,
      })(mode, ofKind);
      if ('refusal' in plan) {
        refusals[plan.refusal] = (refusals[plan.refusal] ?? 0) + 1;
        if (game === 0) break; // the same content refuses every seed alike
        continue;
      }
      games += 1;
      let at = 1;
      for (const { entry, content: built } of plan.rounds) {
        const ids =
          built.form === 'pairs' ? built.pairs.map(({ entry: each }) => each.id) : [entry.id];
        for (const id of ids) answered.set(id, (answered.get(id) ?? 0) + 1);
        const key = `${mode.id}|${entry.id}|${JSON.stringify(normalised(built))}`;
        const known = rounds.get(key);
        if (known === undefined)
          rounds.set(key, {
            mode: mode.id,
            answerId: entry.id,
            answerKind: entry.kind,
            round: at,
            content: built,
            count: 1,
            ranges: [rangeKey],
          });
        else {
          known.count += 1;
          if (!known.ranges.includes(rangeKey)) known.ranges.push(rangeKey);
        }
        at += built.form === 'pairs' ? built.pairs.length : 1;
      }
    }
    stat.games = games;
    stat.refusals = refusals;
    stat.answered = Object.fromEntries(answered);
    console.error(
      `${rangeKey} ${mode.id}: ${games} games, ${eligible.length} eligible (${Math.round((Date.now() - started) / 1000)} s)`,
    );
  }
}

/** A Round with its options in a fixed order, so the same Round shuffled otherwise counts once. */
function normalised(round: RoundContent): unknown {
  if (round.form === 'pick')
    return {
      ...round,
      options: [...round.options].map((o) => o.text).sort(),
      correct: round.options[round.correct]?.text,
    };
  if (round.form === 'pairs') return round.pairs.map((pair) => pair.entry.id).sort();
  if (round.form === 'chips') return { prompt: round.prompt, expected: round.expected };
  if (round.form === 'vowel') return { prompt: round.prompt, stressed: round.stressed };
  return { prompt: round.prompt, expected: round.expected };
}

function countBy(items: readonly string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const item of items) counts[item] = (counts[item] ?? 0) + 1;
  return counts;
}

mkdirSync(outDir, { recursive: true });
writeFileSync(
  `${outDir}/rounds.jsonl`,
  [...rounds.values()]
    .map((record) =>
      JSON.stringify({
        ...record,
        content:
          record.content.form === 'pairs'
            ? {
                ...record.content,
                pairs: record.content.pairs.map(({ entry, word, definition }) => ({
                  id: entry.id,
                  word: word.text,
                  definition,
                })),
              }
            : record.content,
      }),
    )
    .join('\n'),
);
writeFileSync(`${outDir}/summary.json`, JSON.stringify(summary));
console.error(`${rounds.size} distinct Rounds in ${Math.round((Date.now() - started) / 1000)} s`);
