/**
 * The Studio's routes under `/api`, each declared once: its method, path,
 * body, answer and whether the owner reads its refusals. The backend serves
 * them, apps/studio calls them through one typed client, and the studio's
 * tests serve them in process (spec #2747, ADR 0219, after ADR 0064).
 */
import { z } from 'zod';

import {
  FreestyleItemSchema,
  FreestyleListSchema,
  FreestyleRenderSchema,
  GenerationRequestSchema,
  GenerationSchema,
  GroupPostResultSchema,
  HistoryPageSchema,
  MusicTrackSchema,
  OverlayRenderRequestSchema,
  OverlayRenderSchema,
  RatingSchema,
  RewriteSchema,
  ScenarioSchema,
  SignInSchema,
  SIZES,
  SOURCE_BYTES,
  SOURCE_MIMES,
  SourceFactsSchema,
  SourceSchema,
  STUDIO_UPLOAD_BYTES,
  SpendSchema,
  StudioSessionSchema,
  WordHitSchema,
  WordSearchSchema,
} from './studio';
import {
  FreestyleErrorReportSchema,
  FreestyleNoteSchema,
  FreestyleRequestSchema,
} from './studio-freestyle';
import {
  PostItemSchema,
  PostListSchema,
  PostPickRequestSchema,
  PostPickSchema,
  PostWordDraftSchema,
  WordPostCarouselSchema,
} from './studio-post';

/** A refusal the owner reads: its code and the owner's words. */
export const StudioRefusalSchema = z.object({ code: z.string(), message: z.string() });
export type StudioRefusal = z.infer<typeof StudioRefusalSchema>;

/**
 * The statuses of a refusal the owner reads on a route that has them: a
 * step spent for good (409), a request the server cannot do (422), a spent
 * limit (429), a model or a renderer that failed (502) and a part not set
 * up (503).
 */
export const REFUSAL_STATUSES = [409, 422, 429, 502, 503] as const;
export type RefusalStatus = (typeof REFUSAL_STATUSES)[number];

export const isRefusalStatus = (status: number): status is RefusalStatus =>
  REFUSAL_STATUSES.some((refusal) => refusal === status);

/** The names of a path's `:params`. */
export type ParamNames<Path extends string> = Path extends `${string}:${infer Name}/${infer Rest}`
  ? Name | ParamNames<`/${Rest}`>
  : Path extends `${string}:${infer Name}`
    ? Name
    : never;

/** A path's `:params` and their values. */
export type ParamsOf<Path extends string> = Readonly<Record<ParamNames<Path>, string>>;

/** The body of a route that takes none: whatever comes is left unread. */
export const NO_BODY = z.unknown().transform(() => undefined);

/** One route of the Studio's API. */
export interface StudioRoute<Path extends string, Body, Answer, Refusable extends boolean> {
  readonly method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  /** Under `/api`, with `:params`. */
  readonly path: Path;
  /** `NO_BODY` for a route that takes none; a GET's body is its query string. */
  readonly body: z.ZodType<Body>;
  readonly answer: z.ZodType<Answer>;
  /** The status of the answer: 202 for a step that began and ends later. */
  readonly status: 200 | 201 | 202;
  /** Whether the owner reads its refusals of `REFUSAL_STATUSES`. */
  readonly refusable: Refusable;
}

/**
 * A Studio route whose body is a file's bytes, not JSON: its query, the MIME
 * types it takes, its largest size, and its JSON answer. A body of another
 * type answers 415, a larger one 413, an empty one 400.
 */
export interface StudioUpload<Path extends string, Query, Mime extends string, Answer> {
  readonly method: 'PUT';
  /** Under `/api`, with `:params`. */
  readonly path: Path;
  /** `NO_BODY` for an upload that takes none. */
  readonly query: z.ZodType<Query>;
  readonly mimes: readonly Mime[];
  readonly maxBytes: number;
  readonly answer: z.ZodType<Answer>;
  readonly status: 200 | 201;
}

/** A file the browser reads by its URL (an image, a download): its path alone. */
export interface StudioDownload<Path extends string> {
  readonly method: 'GET';
  /** Under `/api`, with `:params`. */
  readonly path: Path;
}

/** What a route's handler answers: the answer, a refusal the owner reads, or nothing found. */
export type StudioReply<Answer> =
  | { readonly kind: 'answer'; readonly answer: Answer }
  | { readonly kind: 'refused'; readonly status: RefusalStatus; readonly refusal: StudioRefusal }
  | { readonly kind: 'not-found' };

/** Whether a request's params hold every `:param` of the path. */
export function hasParams<Path extends string>(
  path: Path,
  params: Readonly<Record<string, string>>,
): params is ParamsOf<Path> {
  return [...path.matchAll(/:(\w+)/g)].every(([, name]) => name !== undefined && name in params);
}

/** Any declared route. */
export type AnyStudioRoute = StudioRoute<string, unknown, unknown, boolean>;

/** A route a request fits: what its method and path ask. */
function studioRoute<const Path extends string, Body, Answer, Refusable extends boolean>(
  route: StudioRoute<Path, Body, Answer, Refusable>,
): StudioRoute<Path, Body, Answer, Refusable> {
  return route;
}

/** Declares an upload: the declaration is checked, its types kept. */
export function studioUpload<Path extends string, Query, Mime extends string, Answer>(
  route: StudioUpload<Path, Query, Mime, Answer>,
): StudioUpload<Path, Query, Mime, Answer> {
  return route;
}

/** Declares a file the browser reads by its URL. */
export function studioDownload<Path extends string>(path: Path): StudioDownload<Path> {
  return { method: 'GET', path };
}

/** The path of a route with its params filled in, under `/api`. */
export function studioPath(path: string, params: Readonly<Record<string, string>>): string {
  return `/api${path.replace(/:(\w+)/g, (_, name: string) => encodeURIComponent(params[name] ?? ''))}`;
}

/** The params of a request's path when it is the route's, under `/api`; undefined when it is not. */
export function matchStudioPath(
  path: string,
  pathname: string,
): Readonly<Record<string, string>> | undefined {
  const names: string[] = [];
  const pattern = path.replace(/:(\w+)/g, (_, name: string) => {
    names.push(name);
    return '([^/]+)';
  });
  const found = new RegExp(`^/api${pattern}$`).exec(pathname);
  if (found === null) return undefined;
  return Object.fromEntries(
    names.map((name, at) => [name, decodeURIComponent(found[at + 1] ?? '')]),
  );
}

/** «Пост»: Word carousels drawn by the Render service and posted to the group. */
export const POST_ROUTES = {
  /** A Word slide drafted from the Entry, and the Word's Rarity. */
  word: studioRoute({
    method: 'GET',
    path: '/posts/words/:wordId',
    body: NO_BODY,
    answer: PostWordDraftSchema,
    status: 200,
    refusable: false,
  }),
  /** Claude picks Words of a theme from our base. */
  pick: studioRoute({
    method: 'POST',
    path: '/posts/pick',
    body: PostPickRequestSchema,
    answer: PostPickSchema,
    status: 200,
    refusable: true,
  }),
  /** Draws the carousel, keeps it and posts it to the group. */
  make: studioRoute({
    method: 'POST',
    path: '/posts',
    body: WordPostCarouselSchema,
    answer: PostItemSchema,
    status: 201,
    refusable: true,
  }),
  /** The latest carousels, newest first. */
  list: studioRoute({
    method: 'GET',
    path: '/posts',
    body: NO_BODY,
    answer: PostListSchema,
    status: 200,
    refusable: false,
  }),
  /** Sends a carousel's album to the group once more. */
  group: studioRoute({
    method: 'POST',
    path: '/posts/:id/group',
    body: NO_BODY,
    answer: PostItemSchema,
    status: 200,
    refusable: false,
  }),
  /** One slide of the carousel, `1.png` and on. */
  slide: studioDownload('/posts/:id/slides/:file'),
  /** The carousel's slides and caption in one ZIP. */
  zip: studioDownload('/posts/:id/slovo-post.zip'),
} as const;

/**
 * The owner's session. A 401 is part of the answer here: no session, or a
 * wrong password. The backend's door serves them, so it reads the body by
 * the declaration but answers in its own words (`studio-auth-routes.ts`).
 */
export const SESSION_ROUTES = {
  /** The session the browser holds. */
  read: studioRoute({
    method: 'GET',
    path: '/session',
    body: NO_BODY,
    answer: StudioSessionSchema,
    status: 200,
    refusable: false,
  }),
  /** Signs in with the owner's password and sets the session cookie. */
  signIn: studioRoute({
    method: 'POST',
    path: '/session',
    body: SignInSchema,
    answer: StudioSessionSchema,
    status: 200,
    refusable: false,
  }),
} as const;

/**
 * A Generation and its editor. A refusal of `generate` and `rewrite` is a
 * spent cap (429) or the model's failure (502), whose body also holds the
 * Generation as stored.
 */
export const GENERATION_ROUTES = {
  /** This month's spend and today's Generations against their caps. */
  spend: studioRoute({
    method: 'GET',
    path: '/spend',
    body: NO_BODY,
    answer: SpendSchema,
    status: 200,
    refusable: false,
  }),
  /** Asks Claude for the Generation's Scenarios, or an idea's Readings. */
  generate: studioRoute({
    method: 'POST',
    path: '/generations',
    body: GenerationRequestSchema,
    answer: GenerationSchema,
    status: 201,
    refusable: true,
  }),
  /** One Generation as stored. */
  read: studioRoute({
    method: 'GET',
    path: '/generations/:id',
    body: NO_BODY,
    answer: GenerationSchema,
    status: 200,
    refusable: false,
  }),
  /** The owner's own edit of one Scenario: stored as it is, no model called. */
  saveScenario: studioRoute({
    method: 'PUT',
    path: '/generations/:id/scenarios/:index',
    body: ScenarioSchema,
    answer: GenerationSchema,
    status: 200,
    refusable: false,
  }),
  /** «Попросити Claude»: rewrites one Scenario by the owner's instruction. */
  rewrite: studioRoute({
    method: 'POST',
    path: '/generations/:id/scenarios/:index/rewrite',
    body: RewriteSchema,
    answer: GenerationSchema,
    status: 200,
    refusable: true,
  }),
} as const;

/** A page of the shared history: `q` searches by word, `cursor` is the page after a `next`. */
export const HistoryQuerySchema = z.object({
  q: z.string().optional(),
  cursor: z.string().optional(),
});
export type HistoryQuery = z.infer<typeof HistoryQuerySchema>;

/**
 * The library: Word search, the shared history and the ratings. The
 * library's handlers read them by the declaration but answer a bad request
 * in their own words (`BAD_REQUEST`).
 */
export const LIBRARY_ROUTES = {
  /** Words of our database like `q`; an empty `q` suggests Words with no video yet. */
  words: studioRoute({
    method: 'GET',
    path: '/words',
    body: WordSearchSchema,
    answer: WordHitSchema.array(),
    status: 200,
    refusable: false,
  }),
  /** One page of the shared history, newest first. */
  history: studioRoute({
    method: 'GET',
    path: '/history',
    body: HistoryQuerySchema,
    answer: HistoryPageSchema,
    status: 200,
    refusable: false,
  }),
  /** Rates one Scenario of a Generation; the answer is the rating as kept. */
  rate: studioRoute({
    method: 'PUT',
    path: '/generations/:id/ratings/:scenario',
    body: RatingSchema,
    answer: RatingSchema,
    status: 200,
    refusable: false,
  }),
} as const;

/**
 * The shared music library. An upload is a form and goes with the binary
 * routes; removing a track answers 204 and the studio does not call it.
 */
export const MUSIC_ROUTES = {
  /** The shared music library, newest first. */
  list: studioRoute({
    method: 'GET',
    path: '/music',
    body: NO_BODY,
    answer: MusicTrackSchema.array(),
    status: 200,
    refusable: false,
  }),
} as const;

/** The overlays' Renders, newest first. */
export const OverlayRenderListSchema = z.strictObject({ items: z.array(OverlayRenderSchema) });

/**
 * A Render of any kind (Scenario, overlay, free-style). Its handler answers
 * a Render not done or a group not set (409) and a failed post (502) in its
 * own words, without a message: the page says the post failed.
 */
export const RENDER_ROUTES = {
  /** «Надіслати ще раз»: the bot posts the done Render to the shared group again. */
  group: studioRoute({
    method: 'POST',
    path: '/renders/:id/group',
    body: NO_BODY,
    answer: GroupPostResultSchema,
    status: 200,
    refusable: false,
  }),
} as const;

/**
 * «Оверлей»: our logo over an uploaded video. The source and the browser's
 * video are uploads (`studioUpload`). The overlay's JSON handlers read these
 * by the declaration but answer a bad request in their own words
 * (`BAD_REQUEST`).
 */
export const OVERLAY_ROUTES = {
  /** Queues a server Render in one size: 201, or 200 when that Render already exists. */
  request: studioRoute({
    method: 'POST',
    path: '/overlays/renders',
    body: OverlayRenderRequestSchema,
    answer: OverlayRenderSchema,
    status: 201,
    refusable: false,
  }),
  /** The latest overlay Renders. */
  list: studioRoute({
    method: 'GET',
    path: '/overlays/renders',
    body: NO_BODY,
    answer: OverlayRenderListSchema,
    status: 200,
    refusable: false,
  }),
  /** An overlay's Render as it stands now. */
  read: studioRoute({
    method: 'GET',
    path: '/overlays/renders/:id',
    body: NO_BODY,
    answer: OverlayRenderSchema,
    status: 200,
    refusable: false,
  }),
  /** The video the logo goes over, its facts in the query. */
  uploadSource: studioUpload({
    method: 'PUT',
    path: '/overlays/sources',
    query: SourceFactsSchema,
    mimes: SOURCE_MIMES,
    maxBytes: SOURCE_BYTES,
    answer: SourceSchema,
    status: 201,
  }),
  /** The browser's video of a Render; it is then done «by browser». */
  uploadVideo: studioUpload({
    method: 'PUT',
    path: '/overlays/renders/:id/video',
    query: NO_BODY,
    mimes: ['video/mp4'],
    maxBytes: STUDIO_UPLOAD_BYTES,
    answer: OverlayRenderSchema,
    status: 200,
  }),
} as const;

/** The size a free-style video's Render is asked in. */
export const FreestyleSizeSchema = z.strictObject({ size: z.enum(SIZES) });

/**
 * «Нове відео в довільному стилі». A call to Claude answers at once with the
 * video `generating`; its refusals are a spent cap (429) and a repair spent
 * for good (409). The Render's request answers 201, or 200 when that Render
 * already exists, so its handler is the route's own; the browser's video is
 * an upload (`studioUpload`).
 */
export const FREESTYLE_ROUTES = {
  /** The latest free-style videos. */
  list: studioRoute({
    method: 'GET',
    path: '/freestyle',
    body: NO_BODY,
    answer: FreestyleListSchema,
    status: 200,
    refusable: false,
  }),
  /** One video as it stands. */
  read: studioRoute({
    method: 'GET',
    path: '/freestyle/:id',
    body: NO_BODY,
    answer: FreestyleItemSchema,
    status: 200,
    refusable: false,
  }),
  /** A prompt becomes a video Claude writes. */
  create: studioRoute({
    method: 'POST',
    path: '/freestyle',
    body: FreestyleRequestSchema,
    answer: FreestyleItemSchema,
    status: 201,
    refusable: true,
  }),
  /** A Scenario's video: the free-style pipeline, the Scenario its prompt. */
  scenarioVideo: studioRoute({
    method: 'POST',
    path: '/generations/:id/scenarios/:index/video',
    body: z.object({}).optional(),
    answer: FreestyleItemSchema,
    status: 201,
    refusable: true,
  }),
  /** A note rewrites the video. */
  rewrite: studioRoute({
    method: 'POST',
    path: '/freestyle/:id/rewrite',
    body: FreestyleNoteSchema,
    answer: FreestyleItemSchema,
    status: 202,
    refusable: true,
  }),
  /** A runtime error the Player met gets one repair. */
  repair: studioRoute({
    method: 'POST',
    path: '/freestyle/:id/repair',
    body: FreestyleErrorReportSchema,
    answer: FreestyleItemSchema,
    status: 202,
    refusable: true,
  }),
  /** Rates the video: вдале or невдале, with a reason. */
  rate: studioRoute({
    method: 'POST',
    path: '/freestyle/:id/rating',
    body: RatingSchema,
    answer: FreestyleItemSchema,
    status: 200,
    refusable: false,
  }),
  /** Queues a server Render in one size: 201, or 200 when that Render already exists. */
  requestRender: studioRoute({
    method: 'POST',
    path: '/freestyle/:id/renders',
    body: FreestyleSizeSchema,
    answer: FreestyleRenderSchema,
    status: 201,
    refusable: false,
  }),
  /** A free-style Render as it stands now. */
  render: studioRoute({
    method: 'GET',
    path: '/freestyle/renders/:id',
    body: NO_BODY,
    answer: FreestyleRenderSchema,
    status: 200,
    refusable: false,
  }),
  /** The browser's video of a Render; it is then done «by browser». */
  uploadVideo: studioUpload({
    method: 'PUT',
    path: '/freestyle/renders/:id/video',
    query: NO_BODY,
    mimes: ['video/mp4'],
    maxBytes: STUDIO_UPLOAD_BYTES,
    answer: FreestyleRenderSchema,
    status: 200,
  }),
} as const;
