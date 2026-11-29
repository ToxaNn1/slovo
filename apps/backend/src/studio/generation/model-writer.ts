import Anthropic from '@anthropic-ai/sdk';

import type { ScenarioWriter } from '../studio-ports';
import { STUDIO_MODEL } from './pricing';

/** Room for three Scenarios with their reasoning; streamed, so no HTTP timeout. */
const MAX_TOKENS = 64_000;

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'] as const;
type ImageType = (typeof IMAGE_TYPES)[number];
const isImageType = (mime: string): mime is ImageType => IMAGE_TYPES.some((type) => type === mime);

/**
 * The studio's model on the «Студія» key (`STUDIO_ANTHROPIC_API_KEY`): one
 * streamed call per ask, the style prompt marked for the prompt cache, the
 * references as image blocks before the task. A refused or cut-off answer
 * rejects, as a failed call does.
 */
export function createModelWriter(apiKey: string): ScenarioWriter {
  const client = new Anthropic({ apiKey });
  return {
    async write({ system, prompt, images }) {
      const message = await client.messages
        .stream({
          model: STUDIO_MODEL,
          max_tokens: MAX_TOKENS,
          output_config: { effort: 'high' },
          system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
          messages: [
            {
              role: 'user',
              content: [
                ...images.flatMap((image) =>
                  isImageType(image.mime)
                    ? [
                        {
                          type: 'image' as const,
                          source: {
                            type: 'base64' as const,
                            media_type: image.mime,
                            data: Buffer.from(image.data).toString('base64'),
                          },
                        },
                      ]
                    : [],
                ),
                { type: 'text' as const, text: prompt },
              ],
            },
          ],
        })
        .finalMessage();
      if (message.stop_reason === 'refusal' || message.stop_reason === 'max_tokens') {
        throw new Error(`the model stopped with ${message.stop_reason}`);
      }
      const text = message.content
        .flatMap((block) => (block.type === 'text' ? [block.text] : []))
        .join('');
      const { usage } = message;
      return {
        text,
        usage: {
          input: usage.input_tokens,
          output: usage.output_tokens,
          cacheRead: usage.cache_read_input_tokens ?? 0,
          cacheWrite: usage.cache_creation_input_tokens ?? 0,
        },
      };
    },
  };
}
