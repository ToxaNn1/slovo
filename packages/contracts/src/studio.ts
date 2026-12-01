/**
 * Студія Рупора (spec #2242): the private video studio's wire types and Zod
 * readers, shared by the backend's studio API, apps/studio and
 * apps/studio-render. A Generation is three Scenarios; a Scenario is one video
 * the studio renders, in any of four sizes, as a Render. `readScenarios` reads
 * the model's raw reply, leniently, into Scenarios.
 */
import { z } from 'zod';

import {
  FREESTYLE_LOOKS,
  FREESTYLE_MAX_SECONDS,
  FREESTYLE_MIN_SECONDS,
  FreestyleSchema,
  FreestyleVideoSchema,
  type FreestyleRequest,
} from './studio-freestyle';

export * from './studio-freestyle';

export const SCENE_TYPES = [
  'text',
  'shout',
  'tiles',
  'quote',
  'question',
  'meaning',
  'stress',
  'fix',
  'end',
] as const;
export type SceneType = (typeof SCENE_TYPES)[number];

/** Рупор's moods a scene can show in its corner; '' is a scene without him. */
export const MASCOT_MOODS = [
  '',
  'waits',
  'shouts',
  'happy',
  'surprised',
  'cringes',
  'sad',
  'celebrates',
  'sleeps',
] as const;
export type MascotMood = (typeof MASCOT_MOODS)[number];

/** The sizes a Scenario renders in; 9:16 is the default. */
export const SIZES = ['9:16', '4:5', '1:1', '16:9'] as const;
export type Size = (typeof SIZES)[number];

/** The sound bed under a video. */
export const BEDS = ['pad', 'beat', 'none'] as const;

/** The video formats, with how Claude builds each; `auto` lets Claude pick. */
export const FORMATS = {
  auto: { name: 'Авто', about: '' },
  missing: {
    name: 'Тобі бракувало слова',
    about:
      'quote — побутова ситуація, де бракує слова, на його місці ___; text «Тобі бракувало слова…»; shout — Рупор вигукує слово; meaning; end.',
  },
  guess: {
    name: 'Вгадай значення',
    about:
      'shout або tiles — слово; question «Що означає «…»?» з трьома варіантами, один правильний (correct — його номер від 0); quote — приклад, де слово в [дужках]; end.',
  },
  stress: {
    name: 'Де наголос',
    about:
      'text «Як наголосити?»; stress — слово, наголошену голосну пиши ВЕЛИКОЮ (бундЮчний); quote — приклад; end.',
  },
  fix: {
    name: 'Знайди помилку',
    about:
      'text «Знайди помилку»; fix — text: речення з типовою помилкою, sub: правильне речення, options: ["Так кажуть","Правильно"]; meaning — коротке пояснення; end.',
  },
  nicer: {
    name: 'Скажи гарніше',
    about:
      'fix — text: буденна фраза чи запозичення, sub: та сама думка з рідкісним українським словом, options: ["Буденно","Гарніше"]; meaning; end.',
  },
  oneword: {
    name: 'Одне слово',
    about: 'tiles — слово складається з плиток; meaning; quote — приклад; end.',
  },
  week: { name: 'Слово тижня', about: 'text «Слово тижня»; tiles; meaning; quote; end.' },
} as const;
export type Format = keyof typeof FORMATS;
const FORMAT_KEYS = [
  'auto',
  'missing',
  'guess',
  'stress',
  'fix',
  'nicer',
  'oneword',
  'week',
] as const satisfies readonly Format[];

/** A scene's length in seconds when nobody gave one. */
export const SCENE_SECONDS: Readonly<Record<SceneType, number>> = {
  text: 2.2,
  shout: 2.6,
  tiles: 2.8,
  quote: 3.8,
  question: 5.2,
  meaning: 3.8,
  stress: 3.2,
  fix: 4.6,
  end: 3.2,
};

/** Where a sound effect is named: one of our sounds, by its id. */
const SoundIdSchema = z.string().regex(/^[a-z0-9-]{1,40}$/);

export const SceneSchema = z.strictObject({
  type: z.enum(SCENE_TYPES),
  text: z.string().max(220),
  sub: z.string().max(320),
  options: z.array(z.string().min(1).max(120)).max(4),
  correct: z.int().min(0).max(3),
  /** Seconds. */
  dur: z.number().min(1).max(9),
  /** Рупор's emotion in this scene. */
  mascot: z.enum(MASCOT_MOODS),
  /** Our sounds played as effects at the scene's start. */
  sounds: z.array(SoundIdSchema).max(4),
});
export type Scene = z.infer<typeof SceneSchema>;

/** The longest piece of uploaded music and the largest upload. */
export const MUSIC_BYTES = 20 * 1024 * 1024;
export const MUSIC_MIMES = [
  'audio/mpeg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/wav',
  'video/mp4',
] as const;

/** A track of the music library under a Scenario: trimmed from–to (seconds), with its own volume. */
export const MusicChoiceSchema = z
  .strictObject({
    trackId: z.uuid(),
    from: z.number().min(0),
    to: z.number().min(0),
    volume: z.number().min(0).max(1),
  })
  .refine(({ from, to }) => to > from, { error: 'to must come after from', path: ['to'] });
export type MusicChoice = z.infer<typeof MusicChoiceSchema>;

/** One video the studio can render: scenes, caption, hashtags and emoji. */
export const ScenarioSchema = z.strictObject({
  title: z.string().min(1).max(120),
  format: z.enum(FORMAT_KEYS),
  why: z.string().max(600),
  /** What the editor should check: meaning, stress, example. */
  check: z.string().max(400),
  theme: z.enum(['light', 'dark']),
  bed: z.enum(BEDS),
  scenes: z.array(SceneSchema).min(1).max(14),
  caption: z.string().max(2200),
  hashtags: z.array(z.string().min(2).max(41)).max(12),
  emoji: z.array(z.string().min(1).max(16)).max(8),
  music: MusicChoiceSchema.nullable(),
});
export type Scenario = z.infer<typeof ScenarioSchema>;

/** One Generation is three Scenarios. */
export const SCENARIOS_PER_GENERATION = 3;

const text = (value: unknown, max: number) =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';
const clamp = (value: unknown, min: number, max: number, fallback: number) => {
  const number = typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN;
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
};
const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : {};
const oneOf = <T extends string>(list: readonly T[], value: unknown, fallback: T): T =>
  list.find((item) => item === value) ?? fallback;
const texts = (value: unknown, max: number, count: number) =>
  Array.isArray(value)
    ? value
        .map((item) => text(item, max))
        .filter(Boolean)
        .slice(0, count)
    : [];

/** Any value as a Scene: an unknown type is a text scene, numbers are clamped. */
export function normScene(value: unknown): Scene {
  const input = record(value);
  const type = oneOf(SCENE_TYPES, input['type'], 'text');
  const scene: Scene = {
    type,
    text: text(input['text'], 220),
    sub: text(input['sub'], 320),
    options: texts(input['options'], 120, 4),
    correct: Math.round(clamp(input['correct'], 0, 3, 0)),
    dur: Math.round(clamp(input['dur'], 1, 9, SCENE_SECONDS[type]) * 10) / 10,
    mascot: oneOf(MASCOT_MOODS, input['mascot'], ''),
    sounds: texts(input['sounds'], 40, 4).filter((id) => SoundIdSchema.safeParse(id).success),
  };
  if (type === 'end') {
    if (scene.text === '') scene.text = 'Тримай слово.';
    if (scene.sub === '') scene.sub = 'Рідкісні українські слова — щодня в кишені';
    if (scene.options.length === 0) scene.options = ['Скоро в App Store'];
  }
  return scene;
}

/** Any value as a Scenario; what the model wrote goes through here. It always ends with an end scene. */
export function normScenario(value: unknown): Scenario {
  const input = record(value);
  // The model of #2238 nested the scenes in a `spec`; it may still.
  const spec = record(input['spec']);
  const given = input['scenes'] ?? spec['scenes'];
  const scenes = (Array.isArray(given) ? given : []).map(normScene).slice(0, 14);
  if (scenes.at(-1)?.type !== 'end') {
    if (scenes.length === 14) scenes.pop();
    if (scenes.length === 0) scenes.push(normScene({ type: 'text', text: 'Слово' }));
    scenes.push(normScene({ type: 'end' }));
  }
  return {
    title: text(input['title'], 120) || 'Сценарій',
    format: oneOf(FORMAT_KEYS, input['format'], 'auto'),
    why: text(input['why'], 600),
    check: text(input['check'], 400),
    theme: (input['theme'] ?? spec['theme']) === 'dark' ? 'dark' : 'light',
    bed: oneOf(BEDS, input['bed'] ?? spec['bed'], 'pad'),
    scenes,
    caption: text(input['caption'], 2200),
    hashtags: hashtagsOf(input['hashtags']),
    emoji: texts(input['emoji'], 16, 8),
    music: null,
  };
}

/** The first JSON value in a text: an object or array between prose, code fences included. */
function firstJson(raw: string): unknown {
  for (let start = raw.search(/[[{]/); start !== -1;) {
    const end = matchingEnd(raw, start);
    if (end === -1) return undefined;
    const candidate = raw.slice(start, end + 1).replace(/,(\s*[}\]])/g, '$1');
    try {
      return JSON.parse(candidate);
    } catch {
      const next = raw.slice(start + 1).search(/[[{]/);
      start = next === -1 ? -1 : start + 1 + next;
    }
  }
  return undefined;
}

/** Where the bracket at `start` closes, strings skipped; -1 when it never does. */
function matchingEnd(raw: string, start: number): number {
  let depth = 0;
  let inString = false;
  for (let index = start; index < raw.length; index++) {
    const char = raw[index];
    if (inString) {
      if (char === '\\') index++;
      else if (char === '"') inString = false;
    } else if (char === '"') inString = true;
    else if (char === '{' || char === '[') depth++;
    else if (char === '}' || char === ']') {
      depth--;
      if (depth === 0) return index;
    }
  }
  return -1;
}

/**
 * The model's raw reply as at most three Scenarios: `{"scenarios": [...]}`,
 * a bare array, or the #2238 `{"variants": [...]}`, inside prose or a code
 * fence, with trailing commas. None when the reply holds no JSON.
 */
export function readScenarios(raw: string): Scenario[] {
  const value = firstJson(raw);
  const input = record(value);
  const list = Array.isArray(value) ? value : (input['scenarios'] ?? input['variants']);
  return Array.isArray(list) ? list.slice(0, SCENARIOS_PER_GENERATION).map(normScenario) : [];
}

// ─── Reading ────────────────────────────────────────────────────────────────

/** One Generation about an idea is three Readings. */
export const READINGS_PER_GENERATION = 3;
/** A Reading's length when the model named none: the middle of 12-15 s. */
export const READING_SECONDS = 13;

/**
 * One reading of the owner's free idea: what the video shows, not a word
 * video. «Зробити це відео» makes it an AI-відео (`readingFreestyle`).
 */
export const ReadingSchema = z.strictObject({
  title: z.string().min(1).max(120),
  /** What happens in the video, in 2-3 sentences. */
  story: z.string().max(600),
  seconds: z.int().min(FREESTYLE_MIN_SECONDS).max(FREESTYLE_MAX_SECONDS),
  caption: z.string().max(2200),
  hashtags: z.array(z.string().min(2).max(41)).max(12),
  emoji: z.array(z.string().min(1).max(16)).max(8),
  /** `slovo` only when the idea asked for Рупор or our style. */
  look: z.enum(FREESTYLE_LOOKS),
});
export type Reading = z.infer<typeof ReadingSchema>;

const hashtagsOf = (value: unknown) =>
  texts(value, 40, 12)
    .map((tag) => `#${tag.replace(/^#+/, '').replace(/\s+/g, '')}`)
    .filter((tag) => tag.length > 1);

/** Any value as a Reading; what the model wrote goes through here. */
export function normReading(value: unknown): Reading {
  const input = record(value);
  return {
    title: text(input['title'], 120) || 'Прочитання',
    story: text(input['story'], 600),
    seconds: Math.round(
      clamp(input['seconds'], FREESTYLE_MIN_SECONDS, FREESTYLE_MAX_SECONDS, READING_SECONDS),
    ),
    caption: text(input['caption'], 2200),
    hashtags: hashtagsOf(input['hashtags']),
    emoji: texts(input['emoji'], 16, 8),
    look: oneOf(FREESTYLE_LOOKS, input['look'], 'clean'),
  };
}

/** The model's raw reply as at most three Readings: `{"readings": [...]}` or a bare array. */
export function readReadings(raw: string): Reading[] {
  const value = firstJson(raw);
  const list = Array.isArray(value) ? value : record(value)['readings'];
  return Array.isArray(list) ? list.slice(0, READINGS_PER_GENERATION).map(normReading) : [];
}

/**
 * «Зробити це відео»: the AI-відео of a Reading, its caption kept with it.
 * Our end card comes with our style only; a clean canvas ends on its own frame.
 */
export function readingFreestyle(reading: Reading): FreestyleRequest {
  return {
    prompt: `${reading.title}\n\n${reading.story}`.trim(),
    seconds: reading.seconds,
    size: '9:16',
    screenshots: [],
    endCard: reading.look === 'slovo',
    look: reading.look,
    post: { caption: reading.caption, hashtags: reading.hashtags, emoji: reading.emoji },
  };
}

/** How long the video of a Scenario runs, in seconds. */
export const scenarioSeconds = (scenario: Scenario) =>
  Math.round(scenario.scenes.reduce((sum, scene) => sum + scene.dur, 0) * 10) / 10;

// ─── Session ────────────────────────────────────────────────────────────────

/** A device stays signed in this long. */
export const STUDIO_SESSION_DAYS = 90;
/** The cookie that carries a studio session. */
export const STUDIO_SESSION_COOKIE = 'studio_session';
/** The header every studio write carries; a page of another site cannot send it. */
export const STUDIO_WRITE_HEADER = 'x-studio';

export const SignInSchema = z.strictObject({ password: z.string().min(1).max(200) });
export type SignIn = z.infer<typeof SignInSchema>;

export const StudioSessionSchema = z.strictObject({ expiresAt: z.iso.datetime() });
export type StudioSession = z.infer<typeof StudioSessionSchema>;

// ─── Words ──────────────────────────────────────────────────────────────────

/** An empty query asks for suggestions: Words that had no video yet. */
export const WordSearchSchema = z.strictObject({ q: z.string().trim().max(60).default('') });

/** A Word of our database (read-only), and whether it already had a video. */
export const WordHitSchema = z.strictObject({
  wordId: z.string().min(1).max(100),
  lemma: z.string().min(1).max(60),
  definition: z.string().max(600),
  /** When the last Render of a Generation of this Word was made; null when none. */
  lastVideoAt: z.iso.datetime().nullable(),
});
export type WordHit = z.infer<typeof WordHitSchema>;

// ─── Generation ─────────────────────────────────────────────────────────────

export const TONES = ['auto', 'funny', 'warm', 'ironic', 'serious'] as const;
export const LENGTHS = ['short', 'medium', 'long'] as const;
/** How much Рупор is in the video. */
export const MASCOT_PLANS = ['auto', 'lots', 'little', 'none'] as const;

/** The largest reference image and the frames a reference video becomes (1 per second). */
export const REFERENCE_BYTES = 20 * 1024 * 1024;
export const MAX_VIDEO_FRAMES = 60;
export const MAX_REFERENCES = 6;

/** A reference: an image or a video's frames go to the model; a link is a note. */
export const ReferenceSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('image'),
    id: z.uuid(),
    name: z.string().max(200),
  }),
  z.strictObject({
    kind: z.literal('video'),
    id: z.uuid(),
    name: z.string().max(200),
    /** The frames the browser cut, one per second. */
    frames: z.int().min(1).max(MAX_VIDEO_FRAMES),
  }),
  z.strictObject({
    kind: z.literal('link'),
    url: z.url({ protocol: /^https?$/ }).max(500),
    note: z.string().trim().max(300),
  }),
]);
export type Reference = z.infer<typeof ReferenceSchema>;

/** What a Generation is about: a Word of our database, or any free word or idea. */
export const SubjectSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('word'),
    wordId: z.string().min(1).max(100),
    lemma: z.string().min(1).max(60),
  }),
  z.strictObject({ kind: z.literal('idea'), text: z.string().trim().min(1).max(2000) }),
]);
export type Subject = z.infer<typeof SubjectSchema>;

export const GenerationRequestSchema = z.strictObject({
  subject: SubjectSchema,
  tone: z.enum(TONES).default('auto'),
  length: z.enum(LENGTHS).default('medium'),
  format: z.enum(FORMAT_KEYS).default('auto'),
  mascot: z.enum(MASCOT_PLANS).default('auto'),
  notes: z.string().trim().max(2000).default(''),
  references: z.array(ReferenceSchema).max(MAX_REFERENCES).default([]),
});
export type GenerationRequest = z.infer<typeof GenerationRequestSchema>;

export const GENERATION_STATUSES = ['generating', 'ready', 'failed'] as const;

const generationFields = {
  id: z.uuid(),
  createdAt: z.iso.datetime(),
  request: GenerationRequestSchema,
  status: z.enum(GENERATION_STATUSES),
  /** Why the model call failed; null unless failed. */
  error: z.string().max(600).nullable(),
  costUsd: z.number().min(0),
};

/**
 * A Generation about a Word gives Scenarios, word videos the studio renders;
 * one about a free idea gives Readings, each of which becomes an AI-відео.
 */
export const GenerationSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('word'),
    ...generationFields,
    scenarios: z.array(ScenarioSchema).max(SCENARIOS_PER_GENERATION),
  }),
  z.strictObject({
    kind: z.literal('idea'),
    ...generationFields,
    readings: z.array(ReadingSchema).max(READINGS_PER_GENERATION),
  }),
]);
export type Generation = z.infer<typeof GenerationSchema>;
export type WordGeneration = Extract<Generation, { kind: 'word' }>;
export type IdeaGeneration = Extract<Generation, { kind: 'idea' }>;

/** «Попросити Claude»: a free-text rewrite of one Scenario. */
export const RewriteSchema = z.strictObject({ instruction: z.string().trim().min(1).max(1000) });
export type Rewrite = z.infer<typeof RewriteSchema>;

// ─── Render ─────────────────────────────────────────────────────────────────

/** Where a Render was made: on the `studio-render` service, or in the browser as the fallback. */
export const RENDERERS = ['server', 'browser'] as const;

/**
 * How the Telegram group post of a done Render ended: still being posted,
 * posted, failed (the studio offers «Надіслати ще раз»), or off when no
 * group is set.
 */
export const GROUP_POSTS = ['pending', 'sent', 'failed', 'off'] as const;
export type GroupPostState = (typeof GROUP_POSTS)[number];

/** What `POST /api/renders/:id/group` answers when the post went out. */
export const GroupPostResultSchema = z.strictObject({ group: z.literal('sent') });
export type GroupPostResult = z.infer<typeof GroupPostResultSchema>;

export const RenderStateSchema = z.discriminatedUnion('status', [
  z.strictObject({
    status: z.literal('queued'),
    /** 1 is next. */
    position: z.int().min(1),
    etaSeconds: z.int().min(0),
  }),
  z.strictObject({
    status: z.literal('rendering'),
    progress: z.number().min(0).max(1),
    etaSeconds: z.int().min(0),
  }),
  z.strictObject({
    status: z.literal('done'),
    by: z.enum(RENDERERS),
    url: z.url(),
    seconds: z.number().min(0),
    group: z.enum(GROUP_POSTS),
  }),
  z.strictObject({ status: z.literal('failed'), error: z.string().max(600) }),
]);
export type RenderState = z.infer<typeof RenderStateSchema>;

export const RenderRequestSchema = z.strictObject({
  scenario: z
    .int()
    .min(0)
    .max(SCENARIOS_PER_GENERATION - 1),
  size: z.enum(SIZES).default('9:16'),
});
export type RenderRequest = z.infer<typeof RenderRequestSchema>;

export const RenderSchema = z.strictObject({
  id: z.uuid(),
  generationId: z.uuid(),
  scenario: z
    .int()
    .min(0)
    .max(SCENARIOS_PER_GENERATION - 1),
  size: z.enum(SIZES),
  createdAt: z.iso.datetime(),
  state: RenderStateSchema,
});
export type Render = z.infer<typeof RenderSchema>;

/** One Render of a free-style video (#2256) in its size, through the same queue. */
export const FreestyleRenderSchema = z.strictObject({
  id: z.uuid(),
  freestyleId: z.uuid(),
  size: z.enum(SIZES),
  createdAt: z.iso.datetime(),
  state: RenderStateSchema,
});
export type FreestyleRender = z.infer<typeof FreestyleRenderSchema>;

/** A free-style video with what its Player draws and its Renders, newest first. */
export const FreestyleItemSchema = z.strictObject({
  freestyle: FreestyleSchema,
  /** Null until a module passed the check. */
  video: FreestyleVideoSchema.nullable(),
  renders: z.array(FreestyleRenderSchema),
});
export type FreestyleItem = z.infer<typeof FreestyleItemSchema>;

/** A render takes at most this long on the server; past this the browser renders. */
export const RENDER_MAX_SECONDS = 10 * 60;
export const BROWSER_FALLBACK_AFTER_SECONDS = 5 * 60;

// ─── «Наш логотип на відео» (#2255) ─────────────────────────────────────────

/**
 * The largest request body the studio's host takes: it is reached through
 * Cloudflare, whose plan refuses a body past 100 MB before the backend sees it.
 */
export const STUDIO_UPLOAD_BYTES = 95 * 1024 * 1024;

/** The largest video a source may be: what one upload carries. */
export const SOURCE_BYTES = STUDIO_UPLOAD_BYTES;
/** MP4 and MOV, as phones and the web give them. */
export const SOURCE_MIMES = ['video/mp4', 'video/quicktime'] as const;
export type SourceMime = (typeof SOURCE_MIMES)[number];
/** The longest source: a short for the feeds, inside the server render's 10 minutes. */
export const SOURCE_MAX_SECONDS = 180;

/** An uploaded video our logo goes over; its length and frame are read in the browser. */
export const SourceSchema = z.strictObject({
  id: z.uuid(),
  name: z.string().min(1).max(200),
  mime: z.enum(SOURCE_MIMES),
  bytes: z.int().min(1).max(SOURCE_BYTES),
  seconds: z.number().positive().max(SOURCE_MAX_SECONDS),
  width: z.int().min(16).max(8192),
  height: z.int().min(16).max(8192),
  createdAt: z.iso.datetime(),
});
export type Source = z.infer<typeof SourceSchema>;

/** What the browser tells of the file it uploads, as the query of the upload. */
export const SourceFactsSchema = z.strictObject({
  name: z.string().trim().min(1).max(200),
  seconds: z.coerce.number().positive().max(SOURCE_MAX_SECONDS),
  width: z.coerce.number().int().min(16).max(8192),
  height: z.coerce.number().int().min(16).max(8192),
});
export type SourceFacts = z.infer<typeof SourceFactsSchema>;

export const CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const;
export type Corner = (typeof CORNERS)[number];

/** A corner of the safe area, or a free point: the centre as shares of the frame. */
export const PlacementSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('corner'), corner: z.enum(CORNERS) }),
  z.strictObject({
    kind: z.literal('free'),
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
  }),
]);
export type Placement = z.infer<typeof PlacementSchema>;

/** `crop` fills the frame and cuts the edges; `fit` shows the whole video on a blurred copy of itself. */
export const FITS = ['crop', 'fit'] as const;

export const OverlaySchema = z.strictObject({
  fit: z.enum(FITS),
  logo: z.strictObject({
    place: PlacementSchema,
    /** The logo's width as a share of the frame's shorter side. */
    size: z.number().min(0.08).max(0.4),
    opacity: z.number().min(0.2).max(1),
  }),
  sticker: z.strictObject({ mood: z.enum(MASCOT_MOODS), place: PlacementSchema }).nullable(),
  text: z
    .strictObject({ text: z.string().trim().min(1).max(120), at: z.enum(['top', 'bottom']) })
    .nullable(),
  /** The card after the video with the app's link. */
  endCard: z
    .strictObject({ seconds: z.number().min(1.5).max(5), link: z.string().trim().min(1).max(80) })
    .nullable(),
});
export type Overlay = z.infer<typeof OverlaySchema>;

/** The overlay a new source starts with: the logo in the top right corner. */
export const DEFAULT_OVERLAY: Overlay = {
  fit: 'crop',
  logo: { place: { kind: 'corner', corner: 'top-right' }, size: 0.18, opacity: 0.9 },
  sticker: null,
  text: null,
  endCard: null,
};

/** The length of the video an overlay makes: the source, then the end card. */
export const overlaySeconds = (source: Pick<Source, 'seconds'>, overlay: Overlay) =>
  source.seconds + (overlay.endCard?.seconds ?? 0);

export const OverlayRenderRequestSchema = z.strictObject({
  sourceId: z.uuid(),
  overlay: OverlaySchema,
  size: z.enum(SIZES).default('9:16'),
});
export type OverlayRenderRequest = z.infer<typeof OverlayRenderRequestSchema>;

/** A Render of an uploaded video with our overlay; it rides the same queue as a Scenario's. */
export const OverlayRenderSchema = z.strictObject({
  id: z.uuid(),
  source: SourceSchema,
  overlay: OverlaySchema,
  size: z.enum(SIZES),
  createdAt: z.iso.datetime(),
  state: RenderStateSchema,
});
export type OverlayRender = z.infer<typeof OverlayRenderSchema>;

// ─── Rating, music, history, spend ──────────────────────────────────────────

export const RatingSchema = z.strictObject({
  verdict: z.enum(['good', 'bad']),
  reason: z.string().trim().max(600).default(''),
});
export type Rating = z.infer<typeof RatingSchema>;

export const MusicTrackSchema = z.strictObject({
  id: z.uuid(),
  name: z.string().min(1).max(200),
  mime: z.enum(MUSIC_MIMES),
  bytes: z.int().min(1).max(MUSIC_BYTES),
  seconds: z.number().min(0),
});
export type MusicTrack = z.infer<typeof MusicTrackSchema>;

export const HistoryItemSchema = z.strictObject({
  generation: GenerationSchema,
  renders: z.array(RenderSchema),
  /** The rating of each Scenario by its index; null where none; none for an idea. */
  ratings: z.array(RatingSchema.nullable()).max(SCENARIOS_PER_GENERATION),
});
export type HistoryItem = z.infer<typeof HistoryItemSchema>;

export const HistoryPageSchema = z.strictObject({
  items: z.array(HistoryItemSchema),
  /** The cursor of the next, older page; null on the last. */
  next: z.string().nullable(),
});
export type HistoryPage = z.infer<typeof HistoryPageSchema>;

export const DAILY_GENERATIONS = 30;
export const MONTHLY_USD = 30;
export const MONTHLY_SERVER_MINUTES = 300;

/** «Витрачено цього місяця: $X з $30». */
export const SpendSchema = z.strictObject({
  monthUsd: z.number().min(0),
  monthCapUsd: z.number().min(0),
  generationsToday: z.int().min(0),
  dailyCap: z.int().min(0),
  serverMinutesMonth: z.number().min(0),
  serverMinutesCap: z.number().min(0),
});
export type Spend = z.infer<typeof SpendSchema>;

// ─── Admin «Студія» ─────────────────────────────────────────────────────────

/** The admin's «Студія» block: exactly three actions. */
export const AdminStudioActionSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('sign-out-everywhere') }),
  z.strictObject({ action: z.literal('change-password'), password: z.string().min(12).max(200) }),
  z.strictObject({ action: z.literal('enable-server-render') }),
]);
export type AdminStudioAction = z.infer<typeof AdminStudioActionSchema>;

export const AdminStudioStateSchema = z.strictObject({
  serverRender: z.boolean(),
  failuresInRow: z.int().min(0),
  signedInDevices: z.int().min(0),
  /** The in-app monthly cap of the model's spend, in dollars; only the owner changes it. */
  monthlyUsd: z.number().min(0),
});
export type AdminStudioState = z.infer<typeof AdminStudioStateSchema>;

/** The owner's monthly cap of the model's spend, beside the three actions. */
export const AdminStudioLimitSchema = z.strictObject({ monthlyUsd: z.number().min(1).max(1000) });
export type AdminStudioLimit = z.infer<typeof AdminStudioLimitSchema>;

// ─── studio-render service ──────────────────────────────────────────────────

/** The header with the shared secret on every call between the backend and `studio-render`. */
export const STUDIO_RENDER_SECRET_HEADER = 'x-studio-render-secret';

/** A job of a Scenario: what the backend asks `studio-render` to render; the service keeps nothing. */
export const ScenarioJobSchema = z.strictObject({
  renderId: z.uuid(),
  scenario: ScenarioSchema,
  size: z.enum(SIZES),
  /** The trimmed music under the video, with a URL the service may read it from. */
  music: z
    .strictObject({
      url: z.url(),
      from: z.number().min(0),
      to: z.number().min(0),
      volume: z.number().min(0).max(1),
    })
    .nullable(),
  /** Where the service PUTs the finished MP4. */
  uploadUrl: z.url(),
  /** Where the service reports progress and the outcome. */
  callbackUrl: z.url(),
});
export type ScenarioJob = z.infer<typeof ScenarioJobSchema>;

/** A job of an uploaded video with our overlay (#2255). */
export const OverlayJobSchema = z.strictObject({
  renderId: z.uuid(),
  overlay: OverlaySchema,
  /** The uploaded video, with a URL the service may read it from. */
  source: z.strictObject({
    url: z.url(),
    seconds: z.number().positive().max(SOURCE_MAX_SECONDS),
    width: z.int().min(16).max(8192),
    height: z.int().min(16).max(8192),
  }),
  size: z.enum(SIZES),
  uploadUrl: z.url(),
  callbackUrl: z.url(),
});
export type OverlayJob = z.infer<typeof OverlayJobSchema>;

/** A free-style video's job (#2256): its module runs in the service's render browser only. */
export const FreestyleJobSchema = z.strictObject({
  renderId: z.uuid(),
  freestyle: FreestyleVideoSchema,
  uploadUrl: z.url(),
  callbackUrl: z.url(),
});
export type FreestyleJob = z.infer<typeof FreestyleJobSchema>;

/** The path of `studio-render` that draws stills of a free-style video for its self-review. */
export const STILLS_PATH = '/stills';

/** The most stills one ask may take. */
export const FREESTYLE_STILLS_MAX = 8;

/** An ask for stills of a free-style video: drawn at once and answered, nothing uploaded. */
export const FreestyleStillsAskSchema = z.strictObject({
  freestyle: FreestyleVideoSchema,
  frames: z.array(z.int().min(0)).min(1).max(FREESTYLE_STILLS_MAX),
});
export type FreestyleStillsAsk = z.infer<typeof FreestyleStillsAskSchema>;

/** The stills, a base64 JPEG each, in the order of the frames asked for. */
export const FreestyleStillsSchema = z.strictObject({
  stills: z.array(z.base64()).max(FREESTYLE_STILLS_MAX),
});
export type FreestyleStills = z.infer<typeof FreestyleStillsSchema>;

/** Every job `studio-render` takes; the strict shapes tell them apart (`'overlay' in job`, `'freestyle' in job`). */
export const RenderJobSchema = z.union([ScenarioJobSchema, OverlayJobSchema, FreestyleJobSchema]);
export type RenderJob = z.infer<typeof RenderJobSchema>;

export const RenderCallbackSchema = z.strictObject({
  renderId: z.uuid(),
  outcome: z.discriminatedUnion('status', [
    z.strictObject({ status: z.literal('progress'), progress: z.number().min(0).max(1) }),
    z.strictObject({
      status: z.literal('done'),
      seconds: z.number().min(0),
      bytes: z.int().min(1),
    }),
    z.strictObject({ status: z.literal('failed'), error: z.string().max(600) }),
  ]),
});
export type RenderCallback = z.infer<typeof RenderCallbackSchema>;
