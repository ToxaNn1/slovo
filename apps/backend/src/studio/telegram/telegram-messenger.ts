import type { TelegramPort } from '../../alerts/telegram-bot';
import type { GroupAlbum, GroupPost, StudioMessenger } from '../studio-ports';

export interface StudioMessengerOptions {
  /** `TELEGRAM_BOT_TOKEN`: the existing bot posts to the group too. */
  readonly token: string;
  /** `STUDIO_TELEGRAM_GROUP_ID`; with none, nothing is posted. */
  readonly groupId: string | undefined;
  /** The owner's bot (alerts/telegram-bot.ts), the only way a message reaches the owner. */
  readonly owner: { readonly bot: TelegramPort; readonly chatId: string } | undefined;
  readonly fetch?: typeof fetch;
  readonly baseUrl?: string;
}

/** Telegram's limit on a video's caption, in characters. */
export const CAPTION_LIMIT = 1024;
/** Telegram's limit on a message, in characters. */
const MESSAGE_LIMIT = 4096;
/** The largest file a bot may upload. */
export const UPLOAD_LIMIT = 50 * 1024 * 1024;
/** An upload of up to 50 MB may take a while; past this it is `failed`. */
const TIMEOUT_MS = 120_000;

/**
 * The studio's Telegram bot. A group post sends the video with the text as its
 * caption; a text over Telegram's caption limit follows the video as its own
 * message, and a video over the upload limit is left out (the text keeps the
 * history link). Telegram unreachable or refusing is `failed`, never a throw;
 * with no group set the post is `off`. A «Пост» carousel goes as one album
 * of documents, so the PNGs reach Instagram lossless (owner, 04.12), its
 * caption under the last.
 */
export function createStudioMessenger({
  token,
  groupId,
  owner,
  fetch: fetchWith = fetch,
  baseUrl = 'https://api.telegram.org',
}: StudioMessengerOptions): StudioMessenger {
  const call = async (method: string, body: FormData | string): Promise<boolean> => {
    try {
      const response = await fetchWith(new URL(`/bot${token}/${method}`, baseUrl), {
        method: 'POST',
        ...(typeof body === 'string' ? { headers: { 'content-type': 'application/json' } } : {}),
        body,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      return response.ok;
    } catch {
      return false;
    }
  };

  const sendText = (chatId: string, text: string) =>
    call('sendMessage', JSON.stringify({ chat_id: chatId, text: text.slice(0, MESSAGE_LIMIT) }));

  const sendVideo = (chatId: string, post: GroupPost, caption: string | undefined) => {
    const form = new FormData();
    form.set('chat_id', chatId);
    form.set('supports_streaming', 'true');
    if (caption !== undefined) form.set('caption', caption);
    form.set(
      'video',
      new Blob([new Uint8Array(post.video.bytes)], { type: post.video.mime }),
      post.fileName,
    );
    return call('sendVideo', form);
  };

  const sendAlbum = (chatId: string, album: GroupAlbum) => {
    const form = new FormData();
    form.set('chat_id', chatId);
    form.set(
      'media',
      JSON.stringify(
        album.slides.map((_, at) => ({
          type: 'document',
          media: `attach://slide${String(at + 1)}`,
          ...(at === album.slides.length - 1
            ? { caption: Array.from(album.caption).slice(0, CAPTION_LIMIT).join('') }
            : {}),
        })),
      ),
    );
    album.slides.forEach(({ file, fileName }, at) => {
      form.set(
        `slide${String(at + 1)}`,
        new Blob([new Uint8Array(file.bytes)], { type: file.mime }),
        fileName,
      );
    });
    return call('sendMediaGroup', form);
  };

  return {
    async postAlbumToGroup(album) {
      if (groupId === undefined) return 'off';
      return (await sendAlbum(groupId, album)) ? 'sent' : 'failed';
    },
    async postToGroup(post) {
      if (groupId === undefined) return 'off';
      const posted =
        post.video.bytes.byteLength > UPLOAD_LIMIT
          ? await sendText(groupId, post.text)
          : post.text.length <= CAPTION_LIMIT
            ? await sendVideo(groupId, post, post.text)
            : (await sendVideo(groupId, post, undefined)) && (await sendText(groupId, post.text));
      return posted ? 'sent' : 'failed';
    },
    async tellOwner(text) {
      if (owner === undefined) return false;
      return (await owner.bot.sendMessage(owner.chatId, text)) === 'sent';
    },
  };
}
