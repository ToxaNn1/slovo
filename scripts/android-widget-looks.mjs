// The looks of Android's Word widget on a running emulator (#2834): each size
// with an ordinary Word, the longest Word, the longest proverb and the empty
// state, then the Streak and the sleeping Mascot, each a screenshot.
//
//   node scripts/android-widget-looks.mjs --out <folder> [--device emulator-5554]
//
// It needs a debug build of the app: `WidgetBoardActivity`
// (`apps/mobile/modules/widget/android/src/debug`) places the widget through the
// system as a launcher does, in the phone's own appearance. It replaces the
// app's Widget Snapshot, which the app writes again as it next runs. It fails
// when a widget does not read its Entry's own text to a screen reader.

import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: { out: { type: 'string' }, device: { type: 'string', default: 'emulator-5554' } },
});
if (values.out === undefined) throw new Error('--out names the folder of the screenshots');
const { out, device } = values;
mkdirSync(out, { recursive: true });

const PACKAGE = 'app.slovo.uk';
const adb = (args, options = {}) =>
  execFileSync('adb', ['-s', device, ...args], { maxBuffer: 64 * 1024 * 1024, ...options });
const shell = (command) => adb(['shell', command]).toString().trim();

const edition = (file) =>
  JSON.parse(readFileSync(new URL(`../editions/uk/${file}`, import.meta.url), 'utf8'));
const texts = edition('strings.json').widget;
const example = edition('widget-snapshot.example.json');
const proverb = edition('seed-snapshot.json')
  .idioms.filter(({ idiomType }) => idiomType === 'proverb')
  .toSorted((a, b) => b.expression.length - a.expression.length)[0];

const today = shell('date +%F');
const word = example.entries[0];
const longest = {
  ...word,
  id: 'w_longest',
  headline: 'тимчасовозобовʼя́заний',
  secondLine: 'Який має обовʼязки лише на певний час, до викупу наділу.',
  voiceOver: 'тимчасовозобовʼязаний, Який має обовʼязки лише на певний час, до викупу наділу.',
};
const longestProverb = {
  id: proverb.id,
  kind: 'idiom',
  headline: proverb.expression,
  secondLine: proverb.primaryDefinition,
  voiceOver: `${proverb.expression}, ${proverb.primaryDefinition}`,
};

// The 2×2, 4×2 and 4×4 cells of a launcher on this phone, in dp.
const pixels = Number(/(\d+)x\d+\s*$/.exec(shell('wm size'))?.[1]);
const density = Number(/(\d+)\s*$/.exec(shell('wm density'))?.[1]);
const wide = Math.floor((pixels * 160) / density) - 32;
const cell = Math.floor((wide - 16) / 2);
const sizes = {
  small: [cell, cell + 14],
  medium: [wide, cell + 14],
  large: [wide, 2 * (cell + 14) + 16],
};

/** The Widget Snapshot of one Entry, or of none. */
const snapshot = (entry, changes = {}) => {
  const { pinned: _pinned, streak: _streak, wordOfTheDaySeenOn: _seen, ...rest } = example;
  return {
    ...rest,
    entries: entry === null ? [] : [entry],
    allEntries: entry === null ? [] : [entry.id],
    ...changes,
  };
};
const looks = [
  ...[
    ['word', word],
    ['longest-word', longest],
    ['longest-proverb', longestProverb],
    ['empty', null],
  ].flatMap(([name, entry]) =>
    Object.keys(sizes).map((size) => ({
      name: `${name}-${size}`,
      size,
      snapshot: snapshot(entry),
      spoken: entry?.voiceOver ?? texts.openApp,
    })),
  ),
  {
    name: 'streak-large',
    size: 'large',
    snapshot: snapshot(word, { streak: { on: today, days: 5, tomorrow: 5 } }),
    spoken: word.voiceOver,
  },
  {
    name: 'seen-medium',
    size: 'medium',
    snapshot: snapshot(word, { wordOfTheDaySeenOn: today }),
    spoken: texts.wordOfTheDaySeen,
  },
];

/** What the screen offers a screen reader, once the widget is drawn. */
async function described(text) {
  let tree = '';
  for (let attempt = 0; attempt < 15; attempt += 1) {
    try {
      tree = shell('uiautomator dump /sdcard/widget.xml > /dev/null && cat /sdcard/widget.xml');
    } catch {
      // The dump fails while the screen still moves.
    }
    if (tree.includes(`content-desc="${text}"`)) return tree;
    await sleep(1000);
  }
  return undefined;
}

shell(`appwidget grantbind --package ${PACKAGE} --user 0`);
let failed = 0;
for (const { name, size, snapshot: shown, spoken } of looks) {
  const [width, height] = sizes[size];
  shell(`am force-stop ${PACKAGE}`);
  adb(
    [
      'shell',
      `run-as ${PACKAGE} sh -c 'mkdir -p no_backup/widget && cat > no_backup/widget/widget-snapshot.json'`,
    ],
    { input: JSON.stringify(shown) },
  );
  shell(
    `am start -W -n ${PACKAGE}/app.slovo.widget.WidgetBoardActivity --ei width ${width} --ei height ${height}`,
  );
  const tree = await described(`${texts.allEntries}. ${spoken}`);
  await sleep(500);
  writeFileSync(join(out, `${name}.png`), adb(['exec-out', 'screencap', '-p']));
  const play = tree?.includes(`content-desc="${texts.listen}"`) ?? false;
  const wantsPlay = size === 'medium' && shown.entries.length > 0 && name !== 'seen-medium';
  const right = tree !== undefined && play === wantsPlay;
  if (!right) failed += 1;
  console.log(`${right ? 'ok    ' : 'FAILED'} ${name} ${width}x${height} dp`);
}
shell(`am force-stop ${PACKAGE}`);
process.exitCode = failed === 0 ? 0 : 1;
