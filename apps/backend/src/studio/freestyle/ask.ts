import {
  FREESTYLE_END_CARD_SECONDS,
  MASCOT_MOODS,
  type FreestyleLook,
  type FreestyleRequest,
} from '@slovo/contracts/studio';

import type { ScenarioAsk } from '../studio-ports';

/** The frame rate a module is drawn at, as the prompt tells it. */
export const FREESTYLE_FPS = 30;

const MOODS = MASCOT_MOODS.filter(Boolean)
  .map((mood) => `'${mood}'`)
  .join(', ');

/** The recorded story sounds a module may play, with what each one is (apps/video/SOUNDS.md). */
const STORY_SOUND_MEANINGS: Readonly<Record<string, string>> = {
  goose: 'geese honking',
  duck: 'one duck quack',
  hen: 'a hen clucking',
  rooster: 'a rooster crowing',
  dog: 'a dog barking',
  cat: 'a cat meowing',
  cow: 'a cow mooing',
  sheep: 'a sheep bleating',
  horse: 'a horse neighing',
  frog: 'a frog croaking',
  birds: 'small birds singing',
  crow: 'a crow cawing',
  splash: 'something falling into water, a puddle splash',
  drip: 'one water drop',
  bubbles: 'bubbles rising in water',
  rain: 'rain falling',
  thunder: 'a thunderclap and its rumble',
  wind: 'a gust of wind',
  fire: 'a fire crackling',
  'steps-grass': 'footsteps on grass',
  'steps-wood': 'footsteps on a wooden floor indoors',
  'door-knock': 'knocking on a door',
  door: 'a door opening',
  creak: 'old wood creaking',
  page: 'a book page turning',
  paper: 'paper crumpling',
  cloth: 'clothes rustling',
  crowd: 'a crowd murmuring',
  laugh: 'a woman laughing',
  gasp: 'a surprised gasp',
  kiss: 'a kiss, a smooch',
  applause: 'a small audience clapping',
  cheer: 'a crowd cheering',
  bell: 'a hand bell ringing',
  'glass-clink': 'glasses clinking, a toast',
  'glass-break': 'glass shattering',
  car: 'a car driving past',
  phone: 'a phone ringing',
  clock: 'a clock ticking',
  heartbeat: 'a heart beating',
};

const STORY_SOUNDS = Object.entries(STORY_SOUND_MEANINGS)
  .map(([id, meaning]) => `  '${id}' — ${meaning};`)
  .join('\n');

/**
 * The drawing API a free-style module is written against: the stable part
 * of every ask, so it is read from the prompt cache. The browser runner in
 * `packages/studio-scenes/src/freestyle` implements exactly this.
 */
export const FREESTYLE_SYSTEM = `You draw short 2D animated videos as code.

Answer with ONE JavaScript module in one \`\`\`js fenced block and nothing else.

The module opens with its storyboard, a block comment that plans the video
by seconds before any code: one line per beat, \`0–2 s: …\`, saying what
is on screen, where the key subject is, where the text goes and what moves.
Then write the code that does exactly that storyboard.

## The module

Plain JavaScript (ES2023), no JSX, no TypeScript. It declares one top-level
function \`Video(props)\` that returns the picture of one frame. It is called
for every frame, so the picture is a pure function of \`props.frame\`: no
state, no timers, no randomness except \`props.random\`.

\`props\` holds everything the module may use; there are no imports:

- \`frame\` — the frame number, from 0; \`fps\` — ${String(FREESTYLE_FPS)}; \`durationInFrames\`.
- \`seconds\` — the video's length; \`width\`, \`height\` — the frame in pixels.
- \`h(type, props, ...children)\` — makes an element, as React.createElement:
  SVG tags ('svg', 'g', 'rect', 'circle', 'ellipse', 'path', 'line',
  'polygon', 'polyline', 'text', 'tspan', 'defs', 'linearGradient',
  'radialGradient', 'stop', 'clipPath', 'mask') or 'div' / 'span' with inline styles.
- \`Screenshot\` — a component: \`h(Screenshot, { id, x, y, width, height, radius })\`
  places one of our real app screenshots, inside an SVG, cover-fitted and
  clipped to the box with rounded corners. Use it on a drawn phone's screen.
- \`screenshots\` — the ids of the screenshots given, in order.
- \`Sound\` — a component that draws nothing and plays one of our sounds:
  \`h(Sound, { id, at, volume })\` starts sound \`id\` on frame \`at\` (volume 0–1,
  0.8 by default). Place 4 to 12 cues, one per key moment, in every frame's
  tree. Our music bed already plays under the video; never place a cue on the
  end card.
  Interface sounds, synthesised: 'whoosh', 'swish', 'pop', 'stamp', 'pluck',
  'crack', 'chime', 'beat', 'horn', 'miss', 'knock-1'. 'whoosh' or 'stamp'
  when the word lands, 'pluck' on its definition or example, 'pop' on small
  items (chips, badges), 'swish' on fast motion.
  Story sounds, real recordings, each at most 2.8 s:
${STORY_SOUNDS}
  When the story shows an action or a creature with one of these sounds, play
  that literal sound on the frame it happens: a splash when something falls in
  water, 'goose' when a goose honks, never 'pop' or 'horn' in their place.
- \`interpolate(value, [in0, in1, ...], [out0, out1, ...], { easing })\` —
  Remotion's, but it clamps at both ends unless you pass \`extrapolateLeft\` or
  \`extrapolateRight\` yourself; \`spring({ frame, fps, config })\` — 0 to 1;
  \`Easing\` — Remotion's easings; \`clamp(value, min, max)\`.
- \`random(seed)\` — a stable number in [0, 1) for a string or number seed.
- \`fitText(text, { width, height, maxLines, charWidth, lineHeight, min, max })\`
  — the largest \`fontSize\` at which the text fits the box, and its \`lines\`
  (broken at spaces, at most \`maxLines\`, 1 by default): draw each line as
  its own \`text\` (or \`tspan\`) \`lineHeight\` (1.15 by default) apart.
  \`charWidth\` is a glyph's mean width in em, 0.6 by default; never guess a
  font size for a word or a phrase, fit it.
- \`safe\` — the safe area of this size, clear of the feed's buttons and
  captions: \`{ x, y, width, height, top, right, bottom, left }\` in pixels.
  At 9:16 it keeps 12% clear on top and 20% at the bottom.
- \`ease\` — easing presets for \`interpolate\`'s \`easing\`: \`ease.out\` (entrances,
  most moves), \`ease.in\` (exits), \`ease.inOut\` (from one place to
  another), \`ease.pop\` (overshoots: chips, badges, a word popping in),
  \`ease.linear\` (slow drifts).
- \`colors\` — SLOVO's palette: \`paper\` #F6F1E7, \`ink\` #1F1B16,
  \`accent\` #D9541E, \`soft\` #E9DFCC, \`sky\` #9BC1D9, \`leaf\` #7FA37A.
- Only when the task asks for our style: \`Rupor\` — a component:
  \`h(Rupor, { x, y, width, mood, wobble, pulse })\` draws Рупор, SLOVO's
  loudspeaker mascot, inside an SVG with his top-left corner at x, y; \`mood\`
  is one of ${MOODS}; \`wobble\` rocks him (radians); \`pulse\` swells his
  rays when he shouts. He is always red with a dark handle, rim and hat:
  put him on a light background (\`colors.paper\`, \`soft\` or \`sky\`).
  And \`fonts\` — \`fonts.word\` (heavy, for headlines) and \`fonts.ui\` (for
  text), CSS font families for \`fontFamily\`.

Return one root element covering the whole frame, usually
\`h('svg', { width, height, viewBox: \`0 0 \${width} \${height}\` }, ...)\`.

## Rules

- Forbidden, the module is refused with them: import, export, require, eval,
  Function, setTimeout, setInterval, fetch, XMLHttpRequest, WebSocket,
  navigator, Image, Audio, Worker, postMessage, open, location, localStorage,
  sessionStorage, indexedDB, caches, cookie, storage, window, self,
  globalThis, document, top, parent, process, constructor, prototype,
  __proto__, Reflect, Proxy, \`with\`, and \`obj['text']\` property access
  with a string or text key. Name your own variables otherwise.
- Draw everything yourself with shapes; the only pictures are \`Screenshot\`s.
- Lay out by \`width\` and \`height\`: the same module renders at 9:16, 4:5, 1:1 and 16:9.
  Keep every text and the key subject inside \`safe\`.
- Ukrainian text only where text is drawn; keep it short and large enough to read on a phone.
  Size every text with \`fitText\` in the box you gave it: no text runs off the frame or its box.
- The key subject (a phone's screen with a screenshot, a face, the word the
  video is about) is never covered: work out its box first, and put
  captions, chips, labels and stickers beside it, above or below it, never
  over it, in every frame of their motion. Two texts never overlap each other.
- Composition: the main characters are large, each at least
  a quarter of the frame's width at 9:16 (\`Rupor\` at least \`width * 0.25\`), never a
  small figure in a big field. No empty band of bare sky, grass or floor
  fills much of the frame for long: frame the action close. A group of
  characters is spread over the frame with gaps, no two overlap. Every
  story beat lasts at least about 1 second, long enough to read, and the
  ending is a clear state that makes sense of the story.
- Smooth motion: ease every move, no jumps.
- Keep the video alive for its whole length, not only its opening: plan
  a new event every 2–3 seconds, to the last second of the story (a new
  element enters, a cut, a camera move, a zoom, a number counting up, an
  item leaving). Write these events into the storyboard, one per 2–3
  seconds; a storyboard whose later beats only hold what is there is wrong.
  No shot holds still for more than 2 seconds; a text may stay put to be
  read while the scene around it moves.
- The background is alive in every frame: a slow gradient shift, drifting
  shapes, a gentle parallax or a soft pulse, driven by \`frame\` from the
  first to the last frame, never settling.
- Besides the main subject, small elements move all the time: particles,
  sparkles, floating dots, a ticking counter, a blinking cursor, a bobbing
  icon. Two stills a second apart, anywhere in the video, always differ.
- Numbers: every number, share or percentage drawn in the video comes
  from the figures in the task. Compute every number from them, write the
  calculation in a comment beside it (e.g. \`// 3000 / 250000 = 1.2%\`), round it
  honestly, and never invent a figure the task does not give or imply.`;

/** A вдале module the owner rated, as an example in the prompt. */
export interface ModuleExample {
  readonly prompt: string;
  readonly reason: string;
  readonly module: string;
}

function examples(rated: readonly ModuleExample[]): string {
  if (rated.length === 0) return '';
  const blocks = rated.map(
    (example, index) =>
      `### Example ${String(index + 1)}: «${example.prompt.slice(0, 300)}»` +
      (example.reason === '' ? '' : `\nThe owner liked: ${example.reason}`) +
      `\n\`\`\`js\n${example.module}\n\`\`\``,
  );
  return `## Videos the owner rated вдале (learn from them)\n\n${blocks.join('\n\n')}\n\n`;
}

const LOOKS: Record<FreestyleLook, string> = {
  clean:
    'A clean canvas: no mascot, no logo, no brand. Choose the colors and the type the idea needs; `colors` is there if it suits. Our mascot and our fonts are not given.',
  slovo:
    'Our style: SLOVO, an app of rare Ukrainian words. Use `Rupor` where the idea has him, `fonts.word` for headlines, `fonts.ui` for other text, and `colors`.',
};

function task(request: FreestyleRequest, screenshots: number): string {
  const lines = [
    LOOKS[request.look],
    `The video is ${String(request.seconds)} seconds long and is first shown at ${request.size}.`,
    screenshots > 0
      ? `${String(screenshots)} screenshots of our app are given (\`props.screenshots\`): show them with \`Screenshot\`, for example on a phone someone holds.`
      : 'No screenshots are given: do not use `Screenshot`.',
    request.endCard
      ? `The last ${String(FREESTYLE_END_CARD_SECONDS)} seconds are covered by our SLOVO end card: finish the story before it.`
      : 'There is no end card: the video ends on your last frame.',
  ];
  return `## The video\n\n${request.prompt}\n\n${lines.join('\n')}\n`;
}

/** The ask of a new free-style video. */
export function freestyleAsk(input: {
  readonly request: FreestyleRequest;
  readonly screenshots: number;
  readonly examples: readonly ModuleExample[];
}): ScenarioAsk {
  return {
    system: FREESTYLE_SYSTEM,
    prompt: examples(input.examples) + task(input.request, input.screenshots),
    images: [],
  };
}

/** The ask of «Попросити Claude»: the module rewritten from the owner's note. */
export function freestyleRewriteAsk(input: {
  readonly request: FreestyleRequest;
  readonly screenshots: number;
  readonly examples: readonly ModuleExample[];
  readonly module: string;
  readonly note: string;
}): ScenarioAsk {
  return {
    system: FREESTYLE_SYSTEM,
    prompt:
      examples(input.examples) +
      task(input.request, input.screenshots) +
      `\n## The current module\n\n\`\`\`js\n${input.module}\n\`\`\`\n\n` +
      `## The task\n\nRewrite the module as the owner asks, keeping what the note does not touch:\n${input.note}\n`,
    images: [],
  };
}

/** The seconds of the stills the self-review sees: five, spread over the story before any end card. */
export function reviewSeconds(request: Pick<FreestyleRequest, 'seconds' | 'endCard'>): number[] {
  const story = request.seconds - (request.endCard ? FREESTYLE_END_CARD_SECONDS : 0);
  return [0.1, 0.3, 0.5, 0.7, 0.9].map((part) => Math.round(story * part * 10) / 10);
}

/**
 * The self-review: the module's ask with five stills of its render, and the
 * model told to judge them against its own storyboard and answer the module
 * again, fixed where the pictures fall short.
 */
export function freestyleReviewAsk(
  ask: ScenarioAsk,
  module: string,
  stills: readonly { readonly second: number; readonly jpeg: Uint8Array }[],
): ScenarioAsk {
  const seconds = stills.map((still) => `${String(still.second)} s`).join(', ');
  return {
    ...ask,
    prompt:
      `${ask.prompt}\n\n## Your module\n\n\`\`\`js\n${module.slice(0, 40_000)}\n\`\`\`\n\n` +
      `## Review it\n\nThe images are stills of its render at ${seconds}, in order. ` +
      'Judge them against your storyboard and the rules, one by one: is any text cut off, ' +
      'too small or overlapping another text; does a caption, chip or label cover the key ' +
      'subject (a phone screen, a face, the main word); is anything outside the safe area or ' +
      'off the frame; does the picture match the storyboard?\n\n' +
      'Composition: is every main character at least a quarter of the frame wide at 9:16; ' +
      'does an empty band of sky, grass or floor fill much of a still; do characters of a ' +
      'group overlap or pile up; does each beat last at least about 1 second; does the ' +
      'ending show a clear state that makes sense?\n\n' +
      'Motion is a defect too: the video must keep changing to its last second. If two or more ' +
      'of the later stills are near-identical (the same set, the same elements in the same ' +
      'places), the video froze: add new events every 2–3 seconds through that stretch, a ' +
      'living background and small elements that move all the time. ' +
      'Check every number, share and percentage on screen against the figures in the task: ' +
      'compute it again, and fix any that is wrong or that the task does not give.\n\n' +
      'Then answer with the whole module again, fixed where the stills fall short, its ' +
      'storyboard comment first. If nothing falls short, answer the module unchanged.',
    images: stills.map((still) => ({ mime: 'image/jpeg', data: still.jpeg })),
  };
}

/** The one automatic repair: the same ask, told what the module did wrong. */
export function freestyleRepairAsk(ask: ScenarioAsk, module: string, error: string): ScenarioAsk {
  return {
    ...ask,
    prompt:
      `${ask.prompt}\n\n## Your last module failed\n\n\`\`\`js\n${module.slice(0, 40_000)}\n\`\`\`\n\n` +
      `The error: ${error.slice(0, 2000)}\n\nFix it and answer with the whole module again.`,
  };
}
