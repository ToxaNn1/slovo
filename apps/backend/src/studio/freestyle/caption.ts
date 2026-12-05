import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';

import type { Database } from '../../database/database';
import { studioFreestyles, studioModelCalls } from '../../database/schema';
import { NO_USAGE, costUsd, paidUsage } from '../generation/pricing';
import type { StudioLimits } from '../limits/studio-limits';
import type { ScenarioAsk, ScenarioWriter, TokenUsage } from '../studio-ports';

/**
 * The ready-to-copy caption of a free-style video's group post (04.12): the
 * owner copies the video to TikTok, Instagram, YouTube and the Telegram
 * channel and pastes this text under it. The model writes its parts from the
 * video's prompt; the order, the SLOVO line and the tag blocks are ours.
 */

/** The longest hook line, in characters. */
const HOOK_LIMIT = 80;

/** Every network's tags start with these three. */
const CORE_TAGS = ['українськамова', 'рідкісніслова', 'slovoapp'] as const;
/** The Telegram channel's own tag. */
const CHANNEL_TAG = 'слово';
/** Tags that only beg for reach; never posted. */
const BANNED_TAGS = new Set(['fyp', 'foryou', 'foryoupage', 'рек', 'реки', 'рекомендації']);
const TOPIC_TAGS = { min: 6, max: 9 } as const;

const SLOVO_LINE = 'SLOVO — безкоштовний застосунок рідкісних українських слів. Скоро в App Store.';

const CAPTION_PROMPT = `You write the caption under a short video of SLOVO, a free Ukrainian app of rare Ukrainian words. The owner posts the same video to TikTok, YouTube Shorts, Instagram Reels and a Telegram channel.

You are given the prompt the video was made from. Write in Ukrainian, plain text, no emoji, no stress marks.

- "hook": one line of at most ${String(HOOK_LIMIT)} characters: the video's word in its plain form plus intrigue. When the video is a quiz or a guess, the hook is the question itself and never gives the answer away.
- "words": the words of the video with their meanings, only the meanings the prompt itself gives. Never invent a meaning, a fact or an etymology; leave the list empty when the prompt gives none.
- "question": one concrete question to the viewer about the video's word or theme.
- "action": one short call to action: save, send to a friend or comment.
- "tags": ${String(TOPIC_TAGS.min)}–${String(TOPIC_TAGS.max)} hashtags of the topic and the words, lowercase, one word each, no apostrophe. Never #fyp, #рек or other tags that beg for reach; never #українськамова, #рідкісніслова or #slovoapp (they are added).
- "instagram": the 2 strongest of those tags for Instagram.
- "telegram": the 1 strongest topic tag for the Telegram channel.

Answer with JSON only: {"hook": "…", "words": [{"word": "…", "meaning": "…"}], "question": "…", "action": "…", "tags": ["…"], "instagram": ["…", "…"], "telegram": "…"}.`;

/** The ask of a caption: the video's prompt and the task. */
function captionAsk(prompt: string): ScenarioAsk {
  return {
    system: CAPTION_PROMPT,
    prompt: `## The video's prompt\n\n${prompt}\n\n## The task\n\nWrite the caption's parts.`,
    images: [],
  };
}

const line = z.string().trim().min(1).max(300);
const CaptionAnswerSchema = z.object({
  hook: line,
  words: z.array(z.object({ word: line, meaning: line })).max(8),
  question: line,
  action: line,
  tags: z.array(z.string()),
  instagram: z.array(z.string()),
  telegram: z.string(),
});

/** A text without stress marks: the combining acute, also inside a precomposed letter. */
const unstressed = (text: string) => text.normalize('NFD').replace(/́/g, '').normalize('NFC').trim();

/** A tag as posted: lowercase letters and digits only, so no apostrophe, space or `#`. */
const tagOf = (tag: string) =>
  unstressed(tag)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');

/** The tags in order, each once, without the empty, the begging and the `taken` ones. */
function cleanTags(tags: readonly string[], taken: readonly string[]): string[] {
  const kept: string[] = [];
  for (const tag of tags.map(tagOf)) {
    if (tag === '' || BANNED_TAGS.has(tag) || taken.includes(tag) || kept.includes(tag)) continue;
    kept.push(tag);
  }
  return kept;
}

const hashtags = (tags: readonly string[]) => tags.map((tag) => `#${tag}`).join(' ');

/**
 * The caption of a reply, or why it cannot be taken: not JSON of the shape,
 * a hook over the limit, or too few topic tags.
 */
function readCaption(reply: string): { readonly caption: string } | { readonly problem: string } {
  const json = /\{[\s\S]*\}/.exec(reply)?.[0];
  let parsed: unknown;
  try {
    parsed = json === undefined ? undefined : JSON.parse(json);
  } catch {
    parsed = undefined;
  }
  const answer = CaptionAnswerSchema.safeParse(parsed);
  if (!answer.success)
    return {
      problem:
        'The answer is not JSON of {"hook", "words", "question", "action", "tags", "instagram", "telegram"}.',
    };
  const { words, question, action, instagram, telegram } = answer.data;
  const hook = unstressed(answer.data.hook);
  if (Array.from(hook).length > HOOK_LIMIT)
    return { problem: `The hook is longer than ${String(HOOK_LIMIT)} characters.` };
  const topics = cleanTags(answer.data.tags, [...CORE_TAGS, CHANNEL_TAG]).slice(0, TOPIC_TAGS.max);
  if (topics.length < TOPIC_TAGS.min)
    return { problem: `Fewer than ${String(TOPIC_TAGS.min)} usable topic tags.` };
  const forInstagram = cleanTags([...instagram, ...topics], CORE_TAGS).slice(0, 2);
  const [forChannel = topics[0]] = cleanTags([telegram], [...CORE_TAGS, CHANNEL_TAG]);

  const caption = [
    hook,
    words.map(({ word, meaning }) => `${unstressed(word)} — ${unstressed(meaning)}`).join('\n'),
    `${unstressed(question)}\n${unstressed(action)}`,
    SLOVO_LINE,
    `TikTok / YouTube:\n${hashtags([...CORE_TAGS, ...topics])}`,
    `Instagram (5):\n${hashtags([...CORE_TAGS, ...forInstagram])}`,
    `Telegram-канал:\n${hashtags([CHANNEL_TAG, ...(forChannel === undefined ? [] : [forChannel])])}`,
  ]
    .filter((part) => part !== '')
    .join('\n\n');
  return { caption };
}

/** The ask that follows a reply that cannot be taken: the same ask, told what went wrong. */
function repairCaption(ask: ScenarioAsk, reply: string, problem: string): ScenarioAsk {
  return {
    ...ask,
    prompt:
      `${ask.prompt}\n\n## Your last answer could not be taken\n\n${reply.slice(0, 2000)}\n\n` +
      `${problem} Answer again with JSON only.`,
  };
}

export interface CaptionDependencies {
  readonly database: Database;
  readonly writer: ScenarioWriter;
  readonly now: () => Date;
  /** The month's budget: with it spent, nothing is asked. */
  readonly limits: Pick<StudioLimits, 'spend'>;
}

/**
 * The caption of a free-style video's group post: the one kept, or one the
 * model writes now (asked once more when its reply cannot be taken), kept on
 * the video. Every call is logged with its cost toward the month; with the
 * month's budget spent nothing is asked. Undefined when there is none, and
 * the post goes as before: a caption never holds a video back.
 */
export async function freestyleCaption(
  { database, writer, now, limits }: CaptionDependencies,
  freestyle: { readonly id: string; readonly prompt: string; readonly caption: string | null },
): Promise<string | undefined> {
  if (freestyle.caption !== null) return freestyle.caption;
  const spend = await limits.spend();
  if (spend.monthUsd >= spend.monthCapUsd) return undefined;

  const log = async (usage: TokenUsage) => {
    const cost = costUsd(usage);
    await database.db.insert(studioModelCalls).values({
      at: now(),
      freestyleId: freestyle.id,
      kind: 'caption',
      inputTokens: usage.input,
      outputTokens: usage.output,
      cacheReadTokens: usage.cacheRead,
      cacheWriteTokens: usage.cacheWrite,
      costUsd: cost,
    });
    await database.db
      .update(studioFreestyles)
      .set({ costUsd: sql`${studioFreestyles.costUsd} + ${cost}` })
      .where(eq(studioFreestyles.id, freestyle.id));
  };

  const ask = captionAsk(freestyle.prompt);
  let next = ask;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let reply: string;
    try {
      const answer = await writer.write(next);
      await log(answer.usage);
      reply = answer.text;
    } catch (cause) {
      const paid = paidUsage(cause);
      if (paid !== NO_USAGE) await log(paid);
      return undefined;
    }
    const read = readCaption(reply);
    if ('caption' in read) {
      await database.db
        .update(studioFreestyles)
        .set({ caption: read.caption })
        .where(eq(studioFreestyles.id, freestyle.id));
      return read.caption;
    }
    next = repairCaption(ask, reply, read.problem);
  }
  return undefined;
}
