import type { Scenario, Size } from '@slovo/contracts/studio';

import type { GroupPost, StudioFile } from '../studio-ports';

/** What the group post of a finished Render is made of. */
export interface FinishedRender {
  /** The Word the video is about, as the studio shows it. */
  readonly word: string;
  readonly scenario: Pick<Scenario, 'caption' | 'hashtags' | 'emoji'>;
  readonly size: Size;
  /** The Generation's page in the studio's history. */
  readonly historyUrl: string;
  readonly video: StudioFile;
}

const hashtag = (tag: string) => (tag.startsWith('#') ? tag : `#${tag}`);

/**
 * The post's text: the word, then the caption with its hashtags and emoji as
 * one block to copy whole, then the size and the history link.
 */
export function groupPostText({
  word,
  scenario,
  size,
  historyUrl,
}: Omit<FinishedRender, 'video'>): string {
  const tags = scenario.hashtags.map(hashtag).join(' ');
  const emoji = scenario.emoji.join(' ');
  const caption = [emoji === '' ? scenario.caption : `${scenario.caption} ${emoji}`, tags]
    .filter((part) => part.trim() !== '')
    .join('\n\n');
  return [`🎬 ${word}`, caption, `Формат: ${size}`, `Історія: ${historyUrl}`]
    .filter((part) => part.trim() !== '')
    .join('\n\n');
}

/** The file name of the video: the word and the size, safe for any chat client. */
export function videoFileName(word: string, size: Size): string {
  const name = word
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  return `${name === '' ? 'video' : name}-${size.replace(':', 'x')}.mp4`;
}

/** The group post of a finished Render. */
export function groupPost(render: FinishedRender): GroupPost {
  return {
    video: render.video,
    fileName: videoFileName(render.word, render.size),
    text: groupPostText(render),
  };
}
