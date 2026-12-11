import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { printSummary } from './cli-common';
import {
  REPORT_FILE,
  runSourcing,
  type KindOutcome,
  type PipelineOptions,
  type ReviewReport,
  type SourcingKind,
} from './index';
import { seededRandom, editionWithSnapshot } from './test-support';

/** An Edition with the UA Edition's config and no content. */
function emptyEdition() {
  return editionWithSnapshot();
}

function options(overrides: Partial<PipelineOptions> = {}): PipelineOptions {
  const workDir = mkdtempSync(join(tmpdir(), 'slovo-pipeline-'));
  return {
    edition: emptyEdition(),
    outDir: join(workDir, 'review'),
    cacheDir: join(workDir, 'cache'),
    fetch: () => Promise.reject(new Error('No network in this test')),
    clock: { now: () => 0, sleep: () => Promise.resolve() },
    random: seededRandom(),
    ...overrides,
  };
}

/** A kind that drafts one Tip per line with `draft`, which may throw. */
function tipsKind(draft: (text: string, newId: () => string) => KindOutcome): SourcingKind<string> {
  return {
    entryKind: 'tip',
    folder: 'tips',
    idPrefix: 't_',
    parseLine: (content) => ({ ok: true, text: content, request: content }),
    start:
      ({ newId }) =>
      (request) =>
        Promise.resolve().then(() => draft(request, newId)),
  };
}

function oneDraft(text: string, newId: () => string): KindOutcome {
  return {
    drafts: [
      {
        entry: { id: newId() },
        headword: text,
        issues: [],
        flags: [],
        summary: { text, group: '—', examples: 0, definition: '' },
      },
    ],
    flags: [],
  };
}

/** Every file of the kind's folder with its content. */
function snapshot(outDir: string): Record<string, string> {
  const dir = join(outDir, 'tips');
  const files: Record<string, string> = {};
  for (const name of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
    const path = join(dir, name);
    if (name.endsWith('.json') || name.endsWith('.md')) files[name] = readFileSync(path, 'utf8');
  }
  return files;
}

describe('a sourcing run', () => {
  it('leaves the previous drafts and report as they were when it stops mid-run', async () => {
    const run = options();
    const first = await runSourcing('один\nдва\n', run, tipsKind(oneDraft));
    expect(first.ok).toBe(true);
    const before = snapshot(run.outDir);
    expect(Object.keys(before)).toHaveLength(3);

    const failing = tipsKind((text, newId) => {
      if (text === 'два') throw new Error('A parser broke');
      return oneDraft(text, newId);
    });
    await expect(runSourcing('один\nдва\n', run, failing)).rejects.toThrow('A parser broke');

    expect(snapshot(run.outDir)).toEqual(before);
    expect(readdirSync(run.outDir)).toEqual(['tips']);
  });

  it('replaces the previous drafts and report when it ends', async () => {
    const run = options();
    await runSourcing('один\nдва\n', run, tipsKind(oneDraft));

    const second = await runSourcing('три\n', run, tipsKind(oneDraft));

    if (!second.ok) throw new Error(second.errors.join('\n'));
    const [draft] = second.report.lemmas.flatMap((lemma) => lemma.drafts);
    expect(Object.keys(snapshot(run.outDir)).sort()).toEqual([
      `drafts/${draft?.id ?? ''}.json`,
      REPORT_FILE,
    ]);
    expect(second.reportFile).toBe(join(run.outDir, 'tips', REPORT_FILE));
    expect(readFileSync(second.reportFile, 'utf8')).toContain('## три (line 1)');
  });

  it('gives up on a new id after many taken ones instead of looping', async () => {
    const run = options({ random: () => 0 });

    await expect(runSourcing('один\nдва\n', run, tipsKind(oneDraft))).rejects.toThrow(
      /No free t_ id/,
    );
  });

  it('ends the review report with the run metrics: lines, ready drafts, yield, requests per ready draft, minutes', async () => {
    let time = 0;
    // The run reads the clock once as it starts and once as it ends: 90 seconds apart.
    const clock = { now: () => (time += 90_000) - 90_000, sleep: () => Promise.resolve() };
    const halfReady = tipsKind((text, newId) => {
      const outcome = oneDraft(text, newId);
      return text.startsWith('не')
        ? { ...outcome, drafts: outcome.drafts.map((draft) => ({ ...draft, issues: ['text: x'] })) }
        : outcome;
    });

    const result = await runSourcing('один\nнедва\nтри\nнечотири\n', options({ clock }), halfReady);

    if (!result.ok) throw new Error(result.errors.join('\n'));
    const report = readFileSync(result.reportFile, 'utf8');
    expect(report.slice(report.indexOf('## Run metrics')).trimEnd().split('\n')).toEqual([
      '## Run metrics',
      '',
      '- Lines read: 4',
      '- Ready drafts: 2',
      '- Yield: 50% (ready drafts per line read)',
      '- Requests per ready draft: 0.0 to the network, 0.0 from the cache',
      '- Wall clock: 1.5 min',
    ]);
  });

  it('reports every repeat of a line against its first line', async () => {
    const result = await runSourcing('один\nОдин\nодин\n', options(), tipsKind(oneDraft));

    expect(result).toEqual({
      ok: false,
      errors: [
        'Line 2: "Один" is already listed on line 1',
        'Line 3: "один" is already listed on line 1',
      ],
    });
  });
});

describe('printSummary', () => {
  const report = (overrides: Partial<ReviewReport>): ReviewReport => ({
    lemmas: [],
    requests: { network: 1, cached: 0, backoffs: 0, unreachable: {} },
    durationMs: 0,
    ...overrides,
  });
  const summary = (result: ReviewReport) => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    return printSummary({ ok: true, report: result, reportFile: '/tmp/report.md' });
  };
  const readyDraft = (id: string) => ({
    id,
    file: `drafts/${id}.json`,
    ready: true,
    headword: id,
    issues: [],
    flags: [],
    summary: { text: id, group: '—', examples: 0, definition: '' },
  });

  it('prints the run metrics after the lines', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const lemmas = [
      {
        lemma: 'коса',
        line: 1,
        drafts: [readyDraft('w_aaaaaa'), readyDraft('w_bbbbbb')],
        flags: [],
      },
      { lemma: 'мжичка', line: 2, drafts: [], flags: [] },
      { lemma: 'плесо', line: 3, drafts: [], flags: [] },
      { lemma: 'ятір', line: 4, drafts: [], flags: [] },
      { lemma: 'дратва', line: 5, drafts: [], flags: [] },
    ];
    const requests = { network: 9, cached: 4, backoffs: 0, unreachable: {} };

    printSummary({
      ok: true,
      report: report({ lemmas, requests, durationMs: 754_000 }),
      reportFile: '/tmp/report.md',
    });

    const printed = log.mock.calls.map(([line]) => String(line));
    expect(printed.slice(printed.indexOf('Run metrics:'))).toEqual([
      'Run metrics:',
      '  Lines read: 5',
      '  Ready drafts: 2',
      '  Yield: 40% (ready drafts per line read)',
      '  Requests per ready draft: 4.5 to the network, 2.0 from the cache',
      '  Wall clock: 12.6 min',
      'Review report: /tmp/report.md',
    ]);
    log.mockRestore();
  });

  it('says no draft was ready instead of dividing by none', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    summary(report({ lemmas: [{ lemma: 'коса', line: 1, drafts: [], flags: [] }] }));

    const printed = log.mock.calls.map(([line]) => String(line));
    expect(printed).toContain('  Yield: 0% (ready drafts per line read)');
    expect(printed).toContain(
      '  Requests per ready draft: none ready (1 to the network, 0 from the cache)',
    );
    log.mockRestore();
  });

  it('gives 0 for a run that fetched every line', () => {
    expect(summary(report({ lemmas: [{ lemma: 'коса', line: 1, drafts: [], flags: [] }] }))).toBe(
      0,
    );
  });

  it('gives 3 when a line failed to fetch', () => {
    const lemmas = [
      { lemma: 'коса', line: 1, drafts: [], flags: [] },
      {
        lemma: 'мжичка',
        line: 2,
        drafts: [],
        flags: [{ kind: 'fetch-failed' as const, message: 'HTTP 500' }],
      },
    ];
    expect(summary(report({ lemmas }))).toBe(3);
  });

  it('gives 3 when goroh.pp.ua was unreachable', () => {
    const requests = {
      network: 0,
      cached: 0,
      backoffs: 0,
      unreachable: { 'goroh.pp.ua': 'timed out' },
    };
    expect(summary(report({ requests }))).toBe(3);
  });
});
