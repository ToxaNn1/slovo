import { describe, expect, it } from 'vitest';

import { createTelegramBot } from '../../alerts/telegram-bot';
import { groupPost } from './group-post';
import { CAPTION_LIMIT, createStudioMessenger, UPLOAD_LIMIT } from './telegram-messenger';

const GROUP = '-1001234567890';
const OWNER = '123456';

interface Sent {
  readonly method: string;
  readonly fields: Record<string, string>;
  readonly video?: { readonly name: string; readonly type: string; readonly bytes: number[] };
}

/** A fake Telegram: keeps every call it gets and answers `status`. */
function fakeTelegram(status = 200) {
  const sent: Sent[] = [];
  const fetch: typeof globalThis.fetch = async (url, init) => {
    const method = url instanceof URL ? (url.pathname.split('/').pop() ?? '') : '';
    const body = init?.body;
    if (body instanceof FormData) {
      const fields: Record<string, string> = {};
      let video: Sent['video'];
      for (const [key, value] of body.entries()) {
        if (typeof value === 'string') fields[key] = value;
        else
          video = {
            name: value.name,
            type: value.type,
            bytes: [...new Uint8Array(await value.arrayBuffer())],
          };
      }
      sent.push({ method, fields, ...(video === undefined ? {} : { video }) });
    } else if (typeof body === 'string') {
      const parsed: unknown = JSON.parse(body);
      const fields: Record<string, string> = {};
      if (typeof parsed === 'object' && parsed !== null)
        for (const [key, value] of Object.entries(parsed)) fields[key] = String(value);
      sent.push({ method, fields });
    }
    return new Response('{"ok":true}', { status });
  };
  return { sent, fetch };
}

function messenger(
  telegram = fakeTelegram(),
  { groupId }: { groupId?: string } = { groupId: GROUP },
) {
  return createStudioMessenger({
    token: 'test-token',
    groupId,
    owner: {
      bot: createTelegramBot({ token: 'test-token', chatId: OWNER, fetch: telegram.fetch }),
      chatId: OWNER,
    },
    fetch: telegram.fetch,
  });
}

const VIDEO = { bytes: new Uint8Array([1, 2, 3]), mime: 'video/mp4' };

const post = (caption = 'Слово, що звучить як дзвін.') =>
  groupPost({
    title: 'Гамування',
    scenario: { caption, hashtags: ['рідкісніслова', '#слово'], emoji: ['🔔', '✨'] },
    size: '9:16',
    historyUrl: 'https://studio.slovoapp.org/history/abc',
    video: VIDEO,
  });

describe('the studio group post', () => {
  it('holds the word, the caption with hashtags and emoji to copy, the size and the history link', () => {
    expect(post()).toEqual({
      video: VIDEO,
      fileName: 'Гамування-9x16.mp4',
      text: [
        '🎬 Гамування',
        'Слово, що звучить як дзвін. 🔔 ✨\n\n#рідкісніслова #слово',
        'Формат: 9:16',
        'Історія: https://studio.slovoapp.org/history/abc',
      ].join('\n\n'),
    });
  });

  it('uploads the video to the group with the text as its caption', async () => {
    const telegram = fakeTelegram();
    expect(await messenger(telegram).postToGroup(post())).toBe('sent');
    expect(telegram.sent).toEqual([
      {
        method: 'sendVideo',
        fields: { chat_id: GROUP, supports_streaming: 'true', caption: post().text },
        video: { name: 'Гамування-9x16.mp4', type: 'video/mp4', bytes: [1, 2, 3] },
      },
    ]);
  });

  it('sends a text over the caption limit after the video, as its own message', async () => {
    const telegram = fakeTelegram();
    const long = post('д'.repeat(CAPTION_LIMIT));
    expect(await messenger(telegram).postToGroup(long)).toBe('sent');
    expect(
      telegram.sent.map(({ method, fields }) => [method, fields['caption'], fields['text']]),
    ).toEqual([
      ['sendVideo', undefined, undefined],
      ['sendMessage', undefined, long.text],
    ]);
  });

  it('sends only the text when the video is over the upload limit', async () => {
    const telegram = fakeTelegram();
    const big = {
      ...post(),
      video: { bytes: new Uint8Array(UPLOAD_LIMIT + 1), mime: 'video/mp4' },
    };
    expect(await messenger(telegram).postToGroup(big)).toBe('sent');
    expect(telegram.sent).toEqual([
      { method: 'sendMessage', fields: { chat_id: GROUP, text: big.text } },
    ]);
  });

  it('posts nothing without a group (off), and answers failed when Telegram refuses or is down', async () => {
    const none = fakeTelegram();
    expect(await messenger(none, {}).postToGroup(post())).toBe('off');
    expect(none.sent).toEqual([]);

    expect(await messenger(fakeTelegram(400)).postToGroup(post())).toBe('failed');
    const down = createStudioMessenger({
      token: 't',
      groupId: GROUP,
      owner: undefined,
      fetch: () => Promise.reject(new Error('offline')),
    });
    expect(await down.postToGroup(post())).toBe('failed');
  });

  it("tells the owner through the owner's bot, in the owner's chat only", async () => {
    const telegram = fakeTelegram();
    expect(await messenger(telegram).tellOwner('Студія: збій')).toBe(true);
    expect(telegram.sent).toEqual([
      { method: 'sendMessage', fields: { chat_id: OWNER, text: 'Студія: збій' } },
    ]);
    const noOwner = createStudioMessenger({ token: 't', groupId: GROUP, owner: undefined });
    expect(await noOwner.tellOwner('Студія: збій')).toBe(false);
  });
});
