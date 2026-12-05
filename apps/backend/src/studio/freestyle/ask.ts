import {
  FREESTYLE_API,
  FREESTYLE_END_CARD_SECONDS,
  MASCOT_MOODS,
  type FreestyleLook,
  type FreestyleRequest,
} from '@slovo/contracts/studio';

import type { ScenarioAsk } from '../studio-ports';

/** Every name a free-style module's `props` holds, one line each, from the contracts' description. */
const API = FREESTYLE_API.map(
  (entry) => `- ${entry.text({ moods: MASCOT_MOODS.filter(Boolean) })}`,
).join('\n');

/**
 * The drawing API a free-style module is written against: the stable part
 * of every ask, so it is read from the prompt cache. Its names come from
 * `FREESTYLE_API` in the contracts, which the browser runner in
 * `packages/studio-scenes/src/freestyle` gives as the module's `props`.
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

${API}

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
