import Anthropic from '@anthropic-ai/sdk';

import { answerSchemaFor, promptFor, SOLVER_SYSTEM, type Solver } from './blind-check';

/** Room for a short JSON answer and the reasoning before it. */
const MAX_TOKENS = 4000;

/**
 * The blind solver on the API: one call per question, low effort, the answer
 * held to the question's JSON schema. No temperature: Sonnet 5.5 refuses a
 * non-default one. No fallback model: a fallback could be the writer model.
 * A refused or cut-off answer rejects, and blindCheck gives that Correction
 * an error.
 */
export function createSolver(apiKey: string, model: string): Solver {
  const client = new Anthropic({ apiKey });
  return {
    async ask(question) {
      const message = await client.messages.create({
        model,
        max_tokens: MAX_TOKENS,
        system: SOLVER_SYSTEM,
        output_config: {
          effort: 'low',
          format: { type: 'json_schema', schema: answerSchemaFor(question) },
        },
        messages: [{ role: 'user', content: promptFor(question) }],
      });
      if (message.stop_reason === 'refusal' || message.stop_reason === 'max_tokens') {
        throw new Error(`test ${question.test}: the solver stopped with ${message.stop_reason}`);
      }
      const { usage } = message;
      return {
        text: message.content
          .flatMap((block) => (block.type === 'text' ? [block.text] : []))
          .join(''),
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
