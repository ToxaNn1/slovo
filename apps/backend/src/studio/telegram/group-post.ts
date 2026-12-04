import type { Scenario, Size } from '@slovo/contracts/studio';

import type { GroupPost, StudioFile } from '../studio-ports';

/** What the group post of a finished Render is made of. */
export interface FinishedRender {
  /**
   * What the video is about: a Scenario's Word, an overlay's source name or
   * the start of a free-style prompt.
   */
  readonly title: string;
  /**
   * The block to copy whole; an overlay's has no hashtags. A free-style
   * video's is the ready caption the model wrote, or the prompt when it wrote none.
   */
  readonly scenario: Pick<Scenario, 'caption' | 'hashtags' | 'emoji'> | ReadyCaption;
  readonly size: Size;
  /** The studio page the Render is listed on: the Generation's, the overlay page or the history. */
  readonly historyUrl: string;
  readonly video: StudioFile;
}

/** A free-style video's caption, ready to copy under the video: posted as it is, without the title. */
export interface ReadyCaption {
  readonly ready: string;
}

const hashtag = (tag: string) => (tag.startsWith('#') ? tag : `#${tag}`);

/**
 * The post's text: the title, then the caption with its hashtags and emoji as
 * one block to copy whole, then the size and the history link. A ready
 * caption takes the place of the title and the block.
 */
export function groupPostText({
  title,
  scenario,
  size,
  historyUrl,
}: Omit<FinishedRender, 'video'>): string {
  if ('ready' in scenario)
    return [scenario.ready, `Формат: ${size}`, `Історія: ${historyUrl}`].join('\n\n');
  const tags = scenario.hashtags.map(hashtag).join(' ');
  const emoji = scenario.emoji.join(' ');
  const caption = [emoji === '' ? scenario.caption : `${scenario.caption} ${emoji}`, tags]
    .filter((part) => part.trim() !== '')
    .join('\n\n');
  return [`🎬 ${title}`, caption, `Формат: ${size}`, `Історія: ${historyUrl}`]
    .filter((part) => part.trim() !== '')
    .join('\n\n');
}

/** The file name of the video: the title and the size, safe for any chat client. */
export function videoFileName(title: string, size: Size): string {
  const name = title
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  return `${name === '' ? 'video' : name}-${size.replace(':', 'x')}.mp4`;
}

/** The group post of a finished Render. */
export function groupPost(render: FinishedRender): GroupPost {
  return {
    video: render.video,
    fileName: videoFileName(render.title, render.size),
    text: groupPostText(render),
  };
}

/** No hashtags or emoji: the block of an overlay's or a free-style video's post. */
export const plainCaption = (caption: string): FinishedRender['scenario'] => ({
  caption,
  hashtags: [],
  emoji: [],
});

/** An uploaded video's name without its extension: «вірусне.mp4» is «вірусне». */
export const sourceTitle = (name: string) => name.replace(/\.[^.]+$/, '') || name;
