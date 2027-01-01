// `pnpm app-pass`: the full Maestro app pass, `apps/mobile/maestro/app-pass.yaml`.
// It opens every screen route of the app and the sheets a tap
// opens, keeping a screenshot of each, and ends with the steps that passed and
// the first that failed.
//
//   pnpm app-pass [--platform ios|android] [--device <udid>] [--expo-go] [--metro <port>]
//                 [--entry <entry id>] [--state <test state>] [--size <text size>]
//                 [--out <folder>]
//
// The simulator (or, with --platform android, the emulator) must be booted
// with the app open from the one Metro (8082 when --metro is left out); the
// script starts no simulator, emulator or Metro. On Android the --state link
// goes through `adb` (to --device, an `adb devices` serial such as
// `emulator-5554`), on iOS through `xcrun simctl`.
// --expo-go runs the pass in Expo Go (`host.exp.Exponent`) through its
// `exp://127.0.0.1:<metro>/--/` links instead of the development client's
// `slovo://`. --state loads a test state first (docs/agents/test-states.md,
// development client only), replacing the simulator's user state:
// `full-saved` gives the Collection steps a Collection and makes them
// required (`COLLECTION=1`). --size sets the text size in Settings after the
// state and before the pass (`system`, `larger` or `largest`, through
// `maestro/set-text-size.yaml`): `largest` shows the longest text. --out keeps the
// screenshots and the log in that folder (a new temporary one by default).
//
// The run holds the machine-wide Maestro lock `/tmp/slovo-maestro.lock`, as
// `pnpm smoke:halves` does: it waits while another run holds it.

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const mobile = fileURLToPath(new URL('../apps/mobile/', import.meta.url));
const LOCK = '/tmp/slovo-maestro.lock';
// Homebrew's openjdk@17 on Intel Macs, then on Apple silicon.
const JAVA_HOMES = ['/usr/local/opt/openjdk@17', '/opt/homebrew/opt/openjdk@17'];
const USAGE =
  'Usage: pnpm app-pass [--platform ios|android] [--device <udid>] [--expo-go] [--metro <port>] [--entry <id>] [--state <name>] [--size <text size>] [--out <folder>]';

function fail(message) {
  console.error(`${message}\n${USAGE}`);
  process.exit(2);
}

const { values } = parseArgs({
  options: {
    platform: { type: 'string', default: 'ios' },
    device: { type: 'string' },
    'expo-go': { type: 'boolean', default: false },
    metro: { type: 'string', default: '8082' },
    entry: { type: 'string' },
    state: { type: 'string' },
    size: { type: 'string' },
    out: { type: 'string' },
  },
});
if (values.platform !== 'ios' && values.platform !== 'android')
  fail(`"${values.platform}" is not a platform: ios or android.`);
if (!/^\d{2,5}$/.test(values.metro)) fail(`"${values.metro}" is not a port.`);
if (values.state !== undefined && values['expo-go']) fail('--state needs the development client.');
if (values.state !== undefined && !/^[a-z0-9-]+$/.test(values.state))
  fail(`"${values.state}" is not a test state name.`);

if (values.size !== undefined && !['system', 'larger', 'largest'].includes(values.size))
  fail(`"${values.size}" is not a text size: system, larger or largest.`);

const out =
  values.out === undefined ? mkdtempSync(join(tmpdir(), 'slovo-app-pass-')) : resolve(values.out);
mkdirSync(out, { recursive: true });

const settings = values['expo-go']
  ? [
      // Expo Go's id is `host.exp.exponent` on Android.
      `APP_ID=host.exp.${values.platform === 'android' ? 'exponent' : 'Exponent'}`,
      `LINK=exp://127.0.0.1:${values.metro}/--/`,
    ]
  : [];
// Maestro 2.13 resolves a relative `takeScreenshot` path in a folder of its
// own, not the run's: the flow writes each screenshot under this absolute one.
// Maestro 2.11 (the Android workflow's) refuses an absolute one: there the
// relative path lands in the test output folder, which is --out.
if (values.platform === 'ios') settings.push(`OUT=${out}`);
if (values.entry !== undefined) settings.push(`ENTRY_ID=${values.entry}`);
// `full-saved` keeps Collections, so the pass requires its Collection steps.
if (values.state === 'full-saved') settings.push('COLLECTION=1');
// The celebrations load test states of their own, so only a run that already replaced the state shows them.
if (values.platform === 'android' && values.state !== undefined) settings.push('CELEBRATIONS=1');

async function takeLock() {
  let told = false;
  for (;;) {
    try {
      mkdirSync(LOCK);
      return;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      if (!told) console.log(`Waiting for ${LOCK} (another Maestro run holds it)…`);
      told = true;
      await sleep(10_000);
    }
  }
}
function releaseLock() {
  rmSync(LOCK, { recursive: true, force: true });
}
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    releaseLock();
    process.exit(130);
  });
}

/** Runs a command to its end, its output on the screen and kept for the log. */
function run(command, args, options) {
  return new Promise((done) => {
    const child = spawn(command, args, options);
    let output = '';
    const collect = (chunk) => {
      output += chunk;
      process.stdout.write(chunk);
    };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    child.on('close', (code) => {
      done({ code: code ?? 1, output });
    });
  });
}

await takeLock();
try {
  if (values.state !== undefined) {
    const link = `slovo://dev/state/${values.state}`;
    const device = values.device === undefined ? [] : ['-s', values.device];
    const { code } =
      values.platform === 'android'
        ? await run(
            'adb',
            [...device, 'shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', link],
            {},
          )
        : await run('xcrun', ['simctl', 'openurl', values.device ?? 'booted', link], {});
    if (code !== 0) process.exit(code);
    await sleep(8_000);
  }
  const env = { ...process.env };
  const javaHome = JAVA_HOMES.find((home) => existsSync(home));
  if (!env.JAVA_HOME && javaHome !== undefined) env.JAVA_HOME = javaHome;
  const deviceArgs = values.device === undefined ? [] : ['--device', values.device];
  if (values.size !== undefined) {
    const flow = join(mobile, 'maestro', 'set-text-size.yaml');
    const { code } = await run(
      'maestro',
      [...deviceArgs, 'test', '--no-ansi', flow, '-e', `SIZE=${values.size}`],
      { cwd: out, env },
    );
    if (code !== 0) process.exit(code);
  }
  const outputArgs = values.platform === 'android' ? ['--test-output-dir', out] : [];
  const args = [
    ...deviceArgs,
    'test',
    '--no-ansi',
    ...outputArgs,
    join(mobile, 'maestro', 'app-pass.yaml'),
    ...settings.flatMap((setting) => ['-e', setting]),
  ];
  const { code, output } = await run('maestro', args, { cwd: out, env });
  writeFileSync(join(out, 'app-pass.log'), output);
  console.log(`\n${code === 0 ? 'App pass: every step passed.' : 'App pass FAILED.'}`);
  console.log(`Screenshots and log: ${out}`);
  process.exitCode = code;
} finally {
  releaseLock();
}
