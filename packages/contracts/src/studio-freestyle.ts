import { z } from 'zod';

/*
 * «Нове відео в довільному стилі» (ticket #2256): a text prompt becomes a 2D
 * animated video whose drawing code the model writes as one module against
 * the small API below. The module runs only in a browser: the page's Player
 * in a sandboxed iframe and the render browser of `studio-render`.
 */

/** The sizes of a free-style video: the same four as a Scenario's. */
const FREESTYLE_SIZES = ['9:16', '4:5', '1:1', '16:9'] as const;

export const FREESTYLE_MIN_SECONDS = 5;
export const FREESTYLE_MAX_SECONDS = 30;
/** The most app screenshots one video may place. */
export const FREESTYLE_SCREENSHOTS = 4;
/** The longest module stored; the model's answer is cut nowhere, it is refused past this. */
export const FREESTYLE_MODULE_CHARACTERS = 60_000;
/** The rated вдале modules that go into the prompt as examples. */
export const FREESTYLE_EXAMPLES = 5;
/** The seconds our SLOVO end card covers at the end of a video that has one. */
export const FREESTYLE_END_CARD_SECONDS = 2;

/**
 * The global names a free-style module's function takes as `undefined`
 * parameters in the browser, and the backend's static check refuses as
 * variables: one list, so a module that passes the check also compiles. A
 * strict function may not take `eval` or `arguments` and `import` is a
 * keyword: the check refuses those on its own.
 */
export const FREESTYLE_SHADOWED = [
  'require',
  'Function',
  'setTimeout',
  'setInterval',
  'setImmediate',
  'queueMicrotask',
  'requestAnimationFrame',
  'requestIdleCallback',
  'importScripts',
  'WebAssembly',
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'WebTransport',
  'EventSource',
  'RTCPeerConnection',
  'navigator',
  'Image',
  'Audio',
  'Request',
  'Response',
  'URL',
  'Blob',
  'FileReader',
  'Worker',
  'SharedWorker',
  'BroadcastChannel',
  'MessageChannel',
  'postMessage',
  'open',
  'close',
  'alert',
  'location',
  'history',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'caches',
  'cookieStore',
  'crypto',
  'window',
  'self',
  'globalThis',
  'global',
  'document',
  'top',
  'parent',
  'frames',
  'opener',
  'process',
  'Reflect',
  'Proxy',
] as const;

/**
 * How a free-style video looks: `clean`, a free canvas with only the palette;
 * `slovo`, our style, with Рупор's vector and our fonts besides the palette.
 */
export const FREESTYLE_LOOKS = ['clean', 'slovo'] as const;
export type FreestyleLook = (typeof FREESTYLE_LOOKS)[number];

/** The post text that goes with a video: a caption ending with a question, hashtags and emoji. */
export const PostSchema = z.strictObject({
  caption: z.string().max(2200),
  hashtags: z.array(z.string().min(2).max(41)).max(12),
  emoji: z.array(z.string().min(1).max(16)).max(8),
});
export type Post = z.infer<typeof PostSchema>;

export const FreestyleRequestSchema = z.strictObject({
  prompt: z.string().trim().min(1).max(2000),
  seconds: z.int().min(FREESTYLE_MIN_SECONDS).max(FREESTYLE_MAX_SECONDS).default(10),
  size: z.enum(FREESTYLE_SIZES).default('9:16'),
  /** Our app screenshots, uploaded as references (images); the module places them by id. */
  screenshots: z.array(z.uuid()).max(FREESTYLE_SCREENSHOTS).default([]),
  /** Whether the video ends on the SLOVO logo card. */
  endCard: z.boolean().default(true),
  look: z.enum(FREESTYLE_LOOKS).default('clean'),
  /** The post of the Reading the video was made from; null for a video made from a prompt. */
  post: PostSchema.nullable().default(null),
});
export type FreestyleRequest = z.infer<typeof FreestyleRequestSchema>;

export const FreestyleNoteSchema = z.strictObject({ note: z.string().trim().min(1).max(1000) });
export type FreestyleNote = z.infer<typeof FreestyleNoteSchema>;

/** A compile or runtime error the page's Player met in the module. */
export const FreestyleErrorReportSchema = z.strictObject({
  version: z.int().min(1),
  error: z.string().trim().min(1).max(2000),
});
export type FreestyleErrorReport = z.infer<typeof FreestyleErrorReportSchema>;

export const FREESTYLE_STATUSES = ['generating', 'ready', 'failed'] as const;

export const FreestyleSchema = z.strictObject({
  id: z.uuid(),
  createdAt: z.iso.datetime(),
  request: FreestyleRequestSchema,
  status: z.enum(FREESTYLE_STATUSES),
  error: z.string().nullable(),
  /** The current module; "" until the first one passed the check. */
  module: z.string().max(FREESTYLE_MODULE_CHARACTERS),
  /** 1 for the first module; every rewrite or repair adds 1. */
  version: z.int().min(0),
  /** Whether the one automatic repair of this version was spent. */
  repaired: z.boolean(),
  costUsd: z.number().min(0),
  rating: z
    .strictObject({ verdict: z.enum(['good', 'bad']), reason: z.string().max(600) })
    .nullable(),
});
export type Freestyle = z.infer<typeof FreestyleSchema>;

/** A screenshot the module places, with a URL the browser may read it from. */
export const FreestyleScreenshotSchema = z.strictObject({ id: z.uuid(), url: z.url() });
export type FreestyleScreenshot = z.infer<typeof FreestyleScreenshotSchema>;

/** What a browser needs to draw a free-style video: the module and its inputs. */
export const FreestyleVideoSchema = z.strictObject({
  module: z.string().min(1).max(FREESTYLE_MODULE_CHARACTERS),
  seconds: z.int().min(FREESTYLE_MIN_SECONDS).max(FREESTYLE_MAX_SECONDS),
  size: z.enum(FREESTYLE_SIZES),
  screenshots: z.array(FreestyleScreenshotSchema).max(FREESTYLE_SCREENSHOTS),
  endCard: z.boolean(),
  look: z.enum(FREESTYLE_LOOKS),
});
export type FreestyleVideo = z.infer<typeof FreestyleVideoSchema>;

/*
 * The page's Player of a free-style video is a sandboxed frame
 * (`sandbox="allow-scripts"`, an opaque origin) the backend serves with its own policy.
 */

/** The frame page's own path on the studio's host. */
export const FREESTYLE_FRAME_PATH = '/freestyle-frame.html';

/**
 * The frame page's Content-Security-Policy: scripts, styles and fonts of
 * the studio alone, pictures from R2's https addresses or the page's own
 * data, our sounds from the studio or the bundle, and no network at all
 * for anything the module could reach.
 */
export const FREESTYLE_FRAME_CSP = [
  "default-src 'none'",
  "script-src 'self' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  'img-src https: data: blob:',
  "media-src 'self' data: blob:",
  "connect-src 'none'",
  "worker-src 'none'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
].join('; ');

/** Frames per second of every studio video, a free-style module's `fps` among them. */
export const STUDIO_FPS = 30;

/**
 * Our sounds by id, the one list: a Scenario's scene names them, a
 * free-style module plays them with `Sound`, and each has its file in
 * `packages/studio-scenes`. Each is offered to a module in the prompt with
 * what it is: a synthesised one is made by the sounds' `make.py`, a
 * recorded one is CC0, at most 2.8 s, its source in the sounds' `SOUNDS.md`.
 * The bed is synthesised too and is never offered: it already plays under
 * a free-style video, and a cue of it would double it. In the prompt's order.
 */
export const STUDIO_SOUNDS = [
  { id: 'whoosh', kind: 'synthesised', meaning: 'air swept past, rising and falling' },
  { id: 'swish', kind: 'synthesised', meaning: 'a short, falling whoosh' },
  { id: 'pop', kind: 'synthesised', meaning: 'a small blip bending up with a click' },
  { id: 'stamp', kind: 'synthesised', meaning: 'a stamp coming down: a thud and a paper slap' },
  { id: 'pluck', kind: 'synthesised', meaning: 'one plucked string, high' },
  { id: 'crack', kind: 'synthesised', meaning: 'a snap and small crackles, something cracking' },
  { id: 'chime', kind: 'synthesised', meaning: 'two soft bell strikes, rising' },
  { id: 'beat', kind: 'synthesised', meaning: 'one bar of drums and bass at 120 BPM' },
  {
    id: 'horn',
    kind: 'synthesised',
    meaning: "Рупор's call: a soft, hollow minor chord through a muffled horn",
  },
  {
    id: 'miss',
    kind: 'synthesised',
    meaning: 'two muffled plucks a semitone apart, a wrong guess',
  },
  { id: 'knock-1', kind: 'synthesised', meaning: 'a wooden letter tile landing on a table' },
  {
    id: 'knock-2',
    kind: 'synthesised',
    meaning: "the same tile landing, a step higher than 'knock-1'",
  },
  {
    id: 'knock-3',
    kind: 'synthesised',
    meaning: "the same tile landing, a step lower than 'knock-1'",
  },
  {
    id: 'pad',
    kind: 'bed',
    meaning: 'a slow, dark D minor chord that breathes for 30 s, fading in over 0.8 s',
  },
  { id: 'goose', kind: 'recorded', meaning: 'geese honking' },
  { id: 'duck', kind: 'recorded', meaning: 'one duck quack' },
  { id: 'hen', kind: 'recorded', meaning: 'a hen clucking' },
  { id: 'rooster', kind: 'recorded', meaning: 'a rooster crowing' },
  { id: 'dog', kind: 'recorded', meaning: 'a dog barking' },
  { id: 'cat', kind: 'recorded', meaning: 'a cat meowing' },
  { id: 'cow', kind: 'recorded', meaning: 'a cow mooing' },
  { id: 'sheep', kind: 'recorded', meaning: 'a sheep bleating' },
  { id: 'horse', kind: 'recorded', meaning: 'a horse neighing' },
  { id: 'frog', kind: 'recorded', meaning: 'a frog croaking' },
  { id: 'birds', kind: 'recorded', meaning: 'small birds singing' },
  { id: 'crow', kind: 'recorded', meaning: 'a crow cawing' },
  { id: 'splash', kind: 'recorded', meaning: 'something falling into water, a puddle splash' },
  { id: 'drip', kind: 'recorded', meaning: 'one water drop' },
  { id: 'bubbles', kind: 'recorded', meaning: 'bubbles rising in water' },
  { id: 'rain', kind: 'recorded', meaning: 'rain falling' },
  { id: 'thunder', kind: 'recorded', meaning: 'a thunderclap and its rumble' },
  { id: 'wind', kind: 'recorded', meaning: 'a gust of wind' },
  { id: 'fire', kind: 'recorded', meaning: 'a fire crackling' },
  { id: 'steps-grass', kind: 'recorded', meaning: 'footsteps on grass' },
  { id: 'steps-wood', kind: 'recorded', meaning: 'footsteps on a wooden floor indoors' },
  { id: 'door-knock', kind: 'recorded', meaning: 'knocking on a door' },
  { id: 'door', kind: 'recorded', meaning: 'a door opening' },
  { id: 'creak', kind: 'recorded', meaning: 'old wood creaking' },
  { id: 'page', kind: 'recorded', meaning: 'a book page turning' },
  { id: 'paper', kind: 'recorded', meaning: 'paper crumpling' },
  { id: 'cloth', kind: 'recorded', meaning: 'clothes rustling' },
  { id: 'crowd', kind: 'recorded', meaning: 'a crowd murmuring' },
  { id: 'laugh', kind: 'recorded', meaning: 'a woman laughing' },
  { id: 'gasp', kind: 'recorded', meaning: 'a surprised gasp' },
  { id: 'kiss', kind: 'recorded', meaning: 'a kiss, a smooch' },
  { id: 'applause', kind: 'recorded', meaning: 'a small audience clapping' },
  { id: 'cheer', kind: 'recorded', meaning: 'a crowd cheering' },
  { id: 'bell', kind: 'recorded', meaning: 'a hand bell ringing' },
  { id: 'glass-clink', kind: 'recorded', meaning: 'glasses clinking, a toast' },
  { id: 'glass-break', kind: 'recorded', meaning: 'glass shattering' },
  { id: 'car', kind: 'recorded', meaning: 'a car driving past' },
  { id: 'phone', kind: 'recorded', meaning: 'a phone ringing' },
  { id: 'clock', kind: 'recorded', meaning: 'a clock ticking' },
  { id: 'heartbeat', kind: 'recorded', meaning: 'a heart beating' },
] as const satisfies readonly {
  readonly id: string;
  readonly kind: 'synthesised' | 'recorded' | 'bed';
  readonly meaning: string;
}[];
export type StudioSoundId = (typeof STUDIO_SOUNDS)[number]['id'];

/** A cue's volume when a module names none. */
export const FREESTYLE_CUE_VOLUME = 0.8;

/**
 * The tags a free-style module may draw: shapes and text, nothing that
 * loads or runs anything. The prompt offers every one of them.
 */
export const FREESTYLE_TAGS = {
  drawing: [
    'svg',
    'g',
    'rect',
    'circle',
    'ellipse',
    'path',
    'line',
    'polygon',
    'polyline',
    'text',
    'tspan',
    'defs',
    'linearGradient',
    'radialGradient',
    'stop',
    'clipPath',
    'mask',
  ],
  filters: ['filter', 'feGaussianBlur', 'feOffset', 'feBlend', 'feColorMatrix', 'feDropShadow'],
  html: ['div', 'span'],
} as const;

/** SLOVO's palette as a free-style module gets it in `colors`. */
export const FREESTYLE_COLORS = {
  paper: '#F6F1E7',
  ink: '#1F1B16',
  accent: '#D9541E',
  soft: '#E9DFCC',
  sky: '#9BC1D9',
  leaf: '#7FA37A',
} as const;

const quoted = (ids: readonly string[]) => ids.map((id) => `'${id}'`).join(', ');

/** The prompt's lines for the sounds of one kind: each id with what it is. */
const sounds = (kind: (typeof STUDIO_SOUNDS)[number]['kind']) =>
  STUDIO_SOUNDS.flatMap((sound) =>
    sound.kind === kind ? [`  '${sound.id}' — ${sound.meaning};`] : [],
  ).join('\n');

/** What a description of the module API is told: the moods Рупор has (they live in `studio.ts`). */
export interface FreestyleApiGiven {
  readonly moods: readonly string[];
}

/**
 * The free-style module API (#2256), the one description of it: each name
 * a module's `props` holds, with what it is for and its arguments as the
 * prompt tells the model. The runner in `packages/studio-scenes` gives
 * exactly these names (`look: 'slovo'` ones only for our style), and the
 * backend's prompt lists every entry's text.
 */
export const FREESTYLE_API = [
  {
    names: ['frame', 'fps', 'durationInFrames'],
    text: () =>
      `\`frame\` — the frame number, from 0; \`fps\` — ${String(STUDIO_FPS)}; \`durationInFrames\`.`,
  },
  {
    names: ['seconds', 'width', 'height'],
    text: () => "`seconds` — the video's length; `width`, `height` — the frame in pixels.",
  },
  {
    names: ['h'],
    text: () => `\`h(type, props, ...children)\` — makes an element, as React.createElement:
  SVG tags (${quoted(FREESTYLE_TAGS.drawing)}) or ${FREESTYLE_TAGS.html.map((tag) => `'${tag}'`).join(' / ')} with inline styles.
  SVG filters for soft shadows, glows and blurs: ${quoted(FREESTYLE_TAGS.filters)}.
  Define a 'filter' with an \`id\` inside 'defs' and apply it with the
  \`filter: 'url(#id)'\` prop, never in \`style\` (a \`url(\` there is dropped).
  Blur a few elements, not the whole frame: a filter costs render time.`,
  },
  {
    names: ['Screenshot'],
    text: () => `\`Screenshot\` — a component: \`h(Screenshot, { id, x, y, width, height, radius })\`
  places one of our real app screenshots, inside an SVG, cover-fitted and
  clipped to the box with rounded corners. Use it on a drawn phone's screen.`,
  },
  {
    names: ['screenshots'],
    text: () => '`screenshots` — the ids of the screenshots given, in order.',
  },
  {
    names: ['Sound'],
    text: () => `\`Sound\` — a component that draws nothing and plays one of our sounds:
  \`h(Sound, { id, at, volume })\` starts sound \`id\` on frame \`at\` (volume 0–1,
  ${String(FREESTYLE_CUE_VOLUME)} by default). Place 4 to 12 cues, one per key moment, in every frame's
  tree. Our music bed already plays under the video; never place a cue on the
  end card.
  Interface sounds, synthesised:
${sounds('synthesised')}
  'whoosh' or 'stamp' when the word lands, 'pluck' on its definition or
  example, 'pop' on small items (chips, badges), 'swish' on fast motion;
  'knock-1', 'knock-2' and 'knock-3' in turn when letters or tiles land one
  after another.
  Story sounds, real recordings, each at most 2.8 s:
${sounds('recorded')}
  When the story shows an action or a creature with one of these sounds, play
  that literal sound on the frame it happens: a splash when something falls in
  water, 'goose' when a goose honks, never 'pop' or 'horn' in their place.`,
  },
  {
    names: ['interpolate', 'spring', 'Easing', 'clamp'],
    text: () => `\`interpolate(value, [in0, in1, ...], [out0, out1, ...], { easing })\` —
  Remotion's, but it clamps at both ends unless you pass \`extrapolateLeft\` or
  \`extrapolateRight\` yourself; \`spring({ frame, fps, config })\` — 0 to 1;
  \`Easing\` — Remotion's easings; \`clamp(value, min, max)\`.`,
  },
  {
    names: ['random'],
    text: () => '`random(seed)` — a stable number in [0, 1) for a string or number seed.',
  },
  {
    names: ['fitText'],
    text: () => `\`fitText(text, { width, height, maxLines, charWidth, lineHeight, min, max })\`
  — the largest \`fontSize\` at which the text fits the box, and its \`lines\`
  (broken at spaces, at most \`maxLines\`, 1 by default): draw each line as
  its own \`text\` (or \`tspan\`) \`lineHeight\` (1.15 by default) apart.
  \`charWidth\` is a glyph's mean width in em, 0.6 by default; never guess a
  font size for a word or a phrase, fit it.`,
  },
  {
    names: ['safe'],
    text: () => `\`safe\` — the safe area of this size, clear of the feed's buttons and
  captions: \`{ x, y, width, height, top, right, bottom, left }\` in pixels.
  At 9:16 it keeps 12.5% clear on top, 24.5% at the bottom, 5.6% on the left
  and 13% on the right.`,
  },
  {
    names: ['ease'],
    text: () => `\`ease\` — easing presets for \`interpolate\`'s \`easing\`: \`ease.out\` (entrances,
  most moves), \`ease.in\` (exits), \`ease.inOut\` (from one place to
  another), \`ease.pop\` (overshoots: chips, badges, a word popping in),
  \`ease.linear\` (slow drifts).`,
  },
  {
    names: ['colors'],
    text: () =>
      `\`colors\` — SLOVO's palette: ${Object.entries(FREESTYLE_COLORS)
        .map(([name, hex]) => `\`${name}\` ${hex}`)
        .join(', ')}.`,
  },
  {
    names: ['Rupor', 'fonts'],
    look: 'slovo',
    text: (
      given: FreestyleApiGiven,
    ) => `Only when the task asks for our style: \`Rupor\` — a component:
  \`h(Rupor, { x, y, width, mood, wobble, pulse })\` draws Рупор, SLOVO's
  loudspeaker mascot, inside an SVG with his top-left corner at x, y; \`mood\`
  is one of ${quoted(given.moods)}; \`wobble\` rocks him (radians); \`pulse\` swells his
  rays when he shouts. He is always red with a dark handle, rim and hat:
  put him on a light background (\`colors.paper\`, \`soft\` or \`sky\`).
  And \`fonts\` — \`fonts.word\` (heavy, for headlines) and \`fonts.ui\` (for
  text), CSS font families for \`fontFamily\`.`,
  },
] as const satisfies readonly {
  readonly names: readonly string[];
  readonly look?: FreestyleLook;
  readonly text: (given: FreestyleApiGiven) => string;
}[];

type FreestyleApiEntry = (typeof FREESTYLE_API)[number];
/** A name a free-style module's `props` holds. */
export type FreestyleName = FreestyleApiEntry['names'][number];
/** The names only our style (`look: 'slovo'`) gives. */
export type FreestyleLookName = Extract<FreestyleApiEntry, { look: 'slovo' }>['names'][number];

/** The names a module of this look is given, in the description's order. */
export function freestyleNames(look: FreestyleLook): FreestyleName[] {
  return FREESTYLE_API.flatMap((entry) =>
    'look' in entry && entry.look !== look ? [] : [...entry.names],
  );
}
