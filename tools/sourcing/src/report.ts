import type { DraftOutcome, DraftUsage, Flag, ReviewReport } from './review-report';

/**
 * How well the run paid off, one metric per line: lines read, ready drafts,
 * the yield (ready drafts per line read), the requests per ready draft and the
 * wall-clock minutes. The review report and the CLI summary both end with it.
 */
export function runMetrics({ lemmas, requests, durationMs }: ReviewReport): string[] {
  const ready = lemmas.flatMap((lemma) => lemma.drafts).filter((draft) => draft.ready).length;
  const yieldPercent = lemmas.length === 0 ? 0 : Math.round((ready / lemmas.length) * 100);
  const perReady =
    ready === 0
      ? `none ready (${String(requests.network)} to the network, ${String(requests.cached)} from the cache)`
      : `${(requests.network / ready).toFixed(1)} to the network, ${(requests.cached / ready).toFixed(1)} from the cache`;
  return [
    `Lines read: ${String(lemmas.length)}`,
    `Ready drafts: ${String(ready)}`,
    `Yield: ${String(yieldPercent)}% (ready drafts per line read)`,
    `Requests per ready draft: ${perReady}`,
    `Wall clock: ${(durationMs / 60_000).toFixed(1)} min`,
  ];
}

/** How much of a ready draft's Definition the «Ready drafts» list shows. */
const DEFINITION_START = 55;

/**
 * The review report as Markdown: what was drafted, and what a human must
 * decide. Near its end is the «Ready drafts» list, one line per ready draft, so a
 * human picks without opening files.
 */
export function formatReviewReport(report: ReviewReport): string {
  const drafts = report.lemmas.flatMap((lemma) => lemma.drafts);
  const ready = drafts.filter((draft) => draft.ready).length;
  const lines = [
    '# Sourcing review',
    '',
    `- Lemmas: ${String(report.lemmas.length)}`,
    `- Drafts ready for review: ${String(ready)} (in \`drafts/\`)`,
    `- Drafts incomplete: ${String(drafts.length - ready)} (in \`incomplete/\`)`,
    `- Lemmas without a draft: ${String(report.lemmas.filter((lemma) => lemma.drafts.length === 0).length)}`,
    `- Requests: ${String(report.requests.network)} to the network, ${String(report.requests.cached)} from the cache, ${String(report.requests.backoffs)} back-off(s)`,
    ...Object.entries(report.requests.unreachable).map(
      ([host, reason]) => `- Skipped for this run: ${host} (${reason})`,
    ),
    '',
    'Every field comes from the sources named in the draft. Nothing below was resolved by the tool.',
  ];
  for (const lemma of report.lemmas) {
    lines.push('', `## ${lemma.lemma} (line ${String(lemma.line)})`, '');
    for (const flag of lemma.flags) lines.push(formatFlag(flag));
    if (lemma.flags.length > 0 && lemma.drafts.length > 0) lines.push('');
    for (const draft of lemma.drafts) lines.push(...formatDraft(draft));
  }
  lines.push('', '## Ready drafts', '');
  for (const { id, summary } of drafts.filter((draft) => draft.ready)) {
    lines.push(
      `- \`${id}\` | ${summary.text} | ${summary.group} | Examples: ${String(summary.examples)} | ${summary.definition.slice(0, DEFINITION_START)}${summary.evidence === undefined ? '' : ` | ${summary.evidence}`}`,
    );
  }
  lines.push('', '## Run metrics', '', ...runMetrics(report).map((metric) => `- ${metric}`));
  return `${lines.join('\n')}\n`;
}

function formatDraft(draft: DraftOutcome): string[] {
  // Incomplete for the issues and flags below it: missing data, or a repeat of an Entry.
  const status = draft.ready ? 'ready for review' : 'incomplete';
  return [
    `- \`${draft.file}\` from ${draft.headword}: ${status}`,
    ...(draft.usage === undefined ? [] : [`  - usage: ${formatUsage(draft.usage)}`]),
    ...draft.issues.map((issue) => `  - schema: ${issue}`),
    ...draft.flags.map((flag) => `  ${formatFlag(flag)}`),
  ];
}

function formatUsage({ grac, plug }: DraftUsage): string {
  return [
    grac === undefined
      ? 'ГРАК —'
      : `ГРАК ${String(grac.hits)} (${String(grac.perMillion)} per million)`,
    plug === undefined
      ? 'PluG —'
      : `PluG ${String(plug.count)}, ${String(plug.sentences.length)} sentence(s)`,
  ].join(', ');
}

function formatFlag({ kind, message }: Flag): string {
  return `- **${kind}**: ${message}`;
}
