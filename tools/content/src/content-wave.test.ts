import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// The content wave launcher lives beside the wave helpers; its dry run is its only check.
const launcher = fileURLToPath(new URL('../../../scripts/content-wave/launch.sh', import.meta.url));

let workDir: string;

beforeEach(() => {
  workDir = mkdtempSync(join(tmpdir(), 'slovo-wave-'));
});

afterEach(() => {
  rmSync(workDir, { recursive: true, force: true });
});

/** Runs the launcher over a plan written into the temp folder, with an empty PATH for `claude`. */
function launch(plan: string, args: string[] = ['--dry-run']) {
  const planFile = join(workDir, 'plan.txt');
  writeFileSync(planFile, plan);
  const run = spawnSync('bash', [launcher, ...args, planFile], {
    encoding: 'utf8',
    env: { PATH: '/usr/bin:/bin', HOME: workDir, TMPDIR: workDir },
  });
  return { status: run.status, stdout: run.stdout, stderr: run.stderr };
}

const samplePlan = `# The 07.11 wave
wave content/1107-wave 90

content/1107-words-a   words     drafts/words-a  15
content/1107-idioms    idioms    drafts/idioms   10 # one implementer per line
`;

describe('launch.sh --dry-run', () => {
  it('prints each brief filled for its implementer and kind', () => {
    const run = launch(samplePlan);

    expect(run.stderr).toBe('');
    expect(run.status).toBe(0);
    const words = run.stdout.split('== content/1107-idioms')[0] ?? '';
    const idioms = run.stdout.split('== content/1107-idioms')[1] ?? '';
    expect(words).toContain('== content/1107-words-a: 15 words from drafts/words-a');
    expect(words).toContain('git checkout -b content/1107-words-a origin/content/1107-wave');
    expect(words).toContain(
      'Grant: push ONLY content/1107-words-a, with the report commit alone; no commit of content, no PR',
    );
    expect(words).toContain('no sourcing');
    expect(words).not.toContain('pnpm source:');
    expect(words).toContain('pnpm content verify drafts/words-a --edition uk');
    expect(words).toContain('pnpm content check word drafts/words-a --edition uk');
    expect(words).toContain('pnpm content forms drafts/words-a --edition uk');
    // The games check runs on the drafts before they are added.
    expect(words.indexOf('pnpm content games drafts/words-a --edition uk')).toBeGreaterThan(-1);
    expect(words.indexOf('pnpm content games')).toBeLessThan(words.indexOf('pnpm content add'));
    expect(words).toContain('pnpm content add word drafts/words-a --edition uk');
    expect(words).toContain('chore: DONE content/1107-words-a');
    expect(idioms).toContain('pnpm content add idiom drafts/idioms --edition uk');
    expect(idioms).not.toContain('pnpm content games');
    expect(idioms).not.toContain('words-a');
  });

  it('keeps every brief within 1.5 KB', () => {
    const run = launch(samplePlan);

    const briefs = run.stdout.split('--- brief\n').slice(1);
    expect(briefs).toHaveLength(2);
    for (const brief of briefs) {
      const text = brief.split('\n--- start')[0] ?? '';
      expect(Buffer.byteLength(text)).toBeLessThanOrEqual(1536);
    }
  });

  it('tells every implementer to write in the Edition own words, never verbatim (ADR 0146)', () => {
    const run = launch(samplePlan);

    expect(run.stdout).toContain('own words, never verbatim (ADR 0146)');
    expect(run.stdout).not.toContain('word for word');
  });

  it('prints the cloud start and one waiter per implementer and starts nothing', () => {
    const run = launch(samplePlan);

    // The log folder is the temp folder through its symlinks, as macOS's /var is /private/var.
    const logs = join(realpathSync(workDir), 'slovo-wave-content-1107-wave');
    expect(run.stdout).toContain(
      `script -q '${logs}/content-1107-words-a.log' claude --cloud "$(cat '${logs}/content-1107-words-a.brief')" </dev/null >/dev/null`,
    );
    expect(run.stdout).toContain(
      `b='content/1107-words-a'; end=$((SECONDS + 90 * 60)); until git ls-remote --exit-code origin "refs/heads/\${b}" >/dev/null && git fetch -q --no-write-fetch-head origin "+refs/heads/\${b}:refs/wave/\${b}" && s=$(git log -1 --format=%s "refs/wave/\${b}") && printf '%s\\n' "$s" | grep -qE '^chore: (DONE|FAILED|STUCK)'; do if [ "$SECONDS" -ge "$end" ]; then echo "STALE \${b}"; exit 1; fi; sleep 60; done; echo "\${b}: $s"`,
    );
    expect(run.stdout).toContain(`b='content/1107-idioms';`);
    expect(run.stdout).not.toContain('FETCH_HEAD');
    // Nothing is written: no log folder, no brief files.
    expect(readdirSync(workDir)).toEqual(['plan.txt']);
  });

  it('refuses an unknown kind by its line before printing anything', () => {
    const run = launch('wave content/1107-wave 90\ncontent/1107-tips tips drafts/tips 5\n');

    expect(run.status).toBe(2);
    expect(run.stdout).toBe('');
    expect(run.stderr).toContain('line 2: unknown kind «tips»');
  });

  it('refuses a plan without its wave line', () => {
    const run = launch('content/1107-words-a words drafts/words-a 15\n');

    expect(run.status).toBe(2);
    expect(run.stderr).toContain('line 1: expected «wave <branch> <minutes>» first');
  });

  it('refuses a count that is not a whole number', () => {
    const run = launch('wave content/1107-wave 90\ncontent/1107-words-a words drafts/w many\n');

    expect(run.status).toBe(2);
    expect(run.stderr).toContain('line 2: expected «<branch> <kind> <drafts folder> <count>»');
  });
});
