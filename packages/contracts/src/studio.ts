/**
 * Студія Рупора (ticket #2238): the private video studio's wire types, shared
 * by the backend's `/studio` API and apps/studio. A Variant is one video
 * scenario as the studio renders it; `normVariant` reads what Claude wrote,
 * leniently, into one.
 */
import { z } from 'zod';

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

export const ASPECTS = ['9:16', '4:5', '16:9'] as const;
export type Aspect = (typeof ASPECTS)[number];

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

export const SceneSchema = z.strictObject({
  type: z.enum(SCENE_TYPES),
  text: z.string().max(220),
  sub: z.string().max(320),
  options: z.array(z.string().min(1).max(120)).max(4),
  correct: z.int().min(0).max(3),
  dur: z.number().min(1).max(9),
  mascot: z.enum(MASCOT_MOODS),
});
export type Scene = z.infer<typeof SceneSchema>;

export const SpecSchema = z.strictObject({
  aspect: z.enum(ASPECTS),
  theme: z.enum(['light', 'dark']),
  bed: z.enum(BEDS),
  scenes: z.array(SceneSchema).min(1).max(14),
});
export type Spec = z.infer<typeof SpecSchema>;

export const VariantSchema = z.strictObject({
  title: z.string().min(1).max(120),
  format: z.enum(FORMAT_KEYS),
  why: z.string().max(600),
  caption: z.string().max(2200),
  hashtags: z.array(z.string().min(2).max(41)).max(12),
  references: z.array(z.string().min(1).max(300)).max(6),
  check: z.string().max(400),
  spec: SpecSchema,
});
export type Variant = z.infer<typeof VariantSchema>;

const text = (value: unknown, max: number) =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';
const clamp = (value: unknown, min: number, max: number, fallback: number) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
};
const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value)) : {};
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
  };
  if (type === 'end') {
    if (scene.text === '') scene.text = 'Тримай слово.';
    if (scene.sub === '') scene.sub = 'Рідкісні українські слова — щодня в кишені';
    if (scene.options.length === 0) scene.options = ['Скоро в App Store'];
  }
  return scene;
}

/** Any value as a Spec of 1 to 14 scenes. */
export function normSpec(value: unknown): Spec {
  const input = record(value);
  const given = Array.isArray(input['scenes']) ? input['scenes'].slice(0, 14).map(normScene) : [];
  return {
    aspect: oneOf(ASPECTS, input['aspect'], '9:16'),
    theme: input['theme'] === 'dark' ? 'dark' : 'light',
    bed: oneOf(BEDS, input['bed'], 'pad'),
    scenes:
      given.length > 0
        ? given
        : [normScene({ type: 'text', text: 'Слово' }), normScene({ type: 'end' })],
  };
}

/** Any value as a Variant; what Claude wrote goes through here. */
export function normVariant(value: unknown): Variant {
  const input = record(value);
  return {
    title: text(input['title'], 120) || 'Варіант',
    format: oneOf(FORMAT_KEYS, input['format'], 'auto'),
    why: text(input['why'], 600),
    caption: text(input['caption'], 2200),
    hashtags: texts(input['hashtags'], 40, 12)
      .map((tag) => tag.replace(/^#?/, '#'))
      .filter((tag) => tag.length > 1),
    references: texts(input['references'], 300, 6),
    check: text(input['check'], 400),
    spec: normSpec(input['spec']),
  };
}

/** How long the video of a Spec runs, in seconds. */
export const specSeconds = (spec: Spec) => spec.scenes.reduce((sum, scene) => sum + scene.dur, 0);

export const TONES = ['auto', 'funny', 'warm', 'ironic', 'serious'] as const;
export const LENGTHS = ['short', 'medium', 'long'] as const;
/** How much Рупор is in the video. */
export const MASCOT_PLANS = ['auto', 'lots', 'little', 'none'] as const;

/** A reference file the assistant attached: kept by the backend under its id. */
export const RefSchema = z.strictObject({
  id: z.uuid(),
  name: z.string().max(200),
  mime: z.string().max(100),
  size: z.int().min(0),
});
export type Ref = z.infer<typeof RefSchema>;

/** The largest reference file, and the largest video. */
export const REF_BYTES = 20 * 1024 * 1024;
export const VIDEO_BYTES = 60 * 1024 * 1024;

/** «Нова заявка»: what the assistant asks for. */
export const BriefSchema = z.strictObject({
  idea: z.string().trim().min(1).max(2000),
  word: z.string().trim().max(60).default(''),
  tone: z.enum(TONES).default('auto'),
  length: z.enum(LENGTHS).default('medium'),
  format: z.enum(FORMAT_KEYS).default('auto'),
  aspect: z.enum(ASPECTS).default('9:16'),
  theme: z.enum(['auto', 'light', 'dark']).default('auto'),
  bed: z.enum(['auto', ...BEDS]).default('auto'),
  mascot: z.enum(MASCOT_PLANS).default('auto'),
  links: z
    .array(z.url({ protocol: /^https?$/ }).max(500))
    .max(6)
    .default([]),
  refs: z.array(RefSchema).max(6).default([]),
});
export type Brief = z.infer<typeof BriefSchema>;

export const STUDIO_ROLES = ['owner', 'assistant'] as const;
export type StudioRole = (typeof STUDIO_ROLES)[number];

/** The header every studio write carries; a page of another site cannot send it. */
export const STUDIO_WRITE_HEADER = 'x-studio';

/** Where a Request is: filed, being written by Claude, with scenarios, or failed. */
export const REQUEST_STATUSES = ['submitted', 'generating', 'ready', 'failed'] as const;

export type Verdict = 'good' | 'bad';

/** A Request as the studio shows it. */
export interface StudioRequest {
  readonly id: string;
  readonly createdAt: string;
  readonly createdBy: StudioRole;
  readonly brief: Brief;
  readonly status: (typeof REQUEST_STATUSES)[number];
  /** Why the last Claude call failed, while it is the newest news. */
  readonly error: string | null;
  readonly variants: readonly Variant[];
  readonly choice: number | null;
  /** An edit by words the owner has yet to approve. */
  readonly pendingEdit: { readonly index: number; readonly note: string } | null;
  readonly video: { readonly mime: string; readonly size: number; readonly at: string } | null;
  readonly verdict: Verdict | null;
  readonly reason: string;
  readonly sharedAt: string | null;
  /** What Claude cost for this Request, in dollars: the owner's view only. */
  readonly costUsd: number | null;
}

export interface StudioSettings {
  /** «Генерує лише Антон». */
  readonly ownerOnly: boolean;
  /** «Правки без підтвердження». */
  readonly editsWithoutApproval: boolean;
  readonly dailyCap: number;
}

export const SettingsSchema = z.strictObject({
  ownerOnly: z.boolean(),
  editsWithoutApproval: z.boolean(),
  dailyCap: z.int().min(0).max(200),
});

export interface StudioMe {
  readonly role: StudioRole;
  readonly settings: StudioSettings;
  /** Generations since the start of today, Kyiv time. */
  readonly usedToday: number;
  /** Dollars spent today: the owner's view only. */
  readonly spentTodayUsd: number | null;
}

export const VerdictSchema = z.strictObject({
  verdict: z.enum(['good', 'bad']),
  reason: z.string().trim().max(600).default(''),
});

export const EditSchema = z.strictObject({
  index: z.int().min(0).max(11),
  note: z.string().trim().min(1).max(600),
});
