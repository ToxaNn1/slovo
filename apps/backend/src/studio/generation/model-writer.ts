import Anthropic from '@anthropic-ai/sdk';

import { type ScenarioWriter, StoppedAnswer, type TokenUsage } from '../studio-ports';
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
 * rejects with its paid tokens (`StoppedAnswer`).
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
      const { usage: given } = message;
      const usage: TokenUsage = {
        input: given.input_tokens,
        output: given.output_tokens,
        cacheRead: given.cache_read_input_tokens ?? 0,
        cacheWrite: given.cache_creation_input_tokens ?? 0,
      };
      if (message.stop_reason === 'refusal' || message.stop_reason === 'max_tokens') {
        throw new StoppedAnswer(message.stop_reason, usage);
      }
      const text = message.content
        .flatMap((block) => (block.type === 'text' ? [block.text] : []))
        .join('');
      return { text, usage };
    },
  };
}
