/**
 * The drawing module of a free-style video as the model writes it: checked,
 * repaired once with the error, and self-reviewed on five stills.
 */
import { STUDIO_FPS, type FreestyleRequest } from '@slovo/contracts/studio';

import { NO_USAGE, costUsd } from '../generation/pricing';
import { MODEL_FAILED, type Answer, type Read, type StepModel } from '../model-step';
import type { ScenarioAsk, TokenUsage } from '../studio-ports';
import { freestyleRepairAsk, freestyleReviewAsk, reviewSeconds } from './ask';
import { checkModule, readModule } from './check';
import type { FreestyleDependencies } from './freestyle-routes-store';
import { freestyleVideoOf } from './video';

const REFUSED = (error: string) =>
  `Claude двічі написав код, який не пройшов перевірку (${error}). Спробуй ще раз або зміни запит.`;

/**
 * A module that already cost this much to write is not reviewed: a story
 * prompt costs about $0.6–0.8 to write and a review call about $0.2–0.35,
 * so a reviewed video stays under about $1.6. `guardSpend` still holds the
 * month's budget.
 */
const REVIEW_SKIP_ABOVE_USD = 1.2;

/** What a module from the model came to. */
export type Written = Answer<string>;

/**
 * A module from the model that passes the check. A module that does not
 * compile or reaches past the API gets one repair request with the error,
 * while `attempts` allows.
 */
export function writeModule(
  model: StepModel,
  ask: ScenarioAsk,
  attempts: number,
): Promise<Written> {
  return model.ask(
    ask,
    (text): Read<string> => {
      const module = readModule(text);
      const checked = checkModule(module);
      return checked.ok
        ? { ok: true, value: module }
        : {
            ok: false,
            problem: checked.error,
            repair: freestyleRepairAsk(ask, module, checked.error),
          };
    },
    attempts,
  );
}

/** The owner's words for a module that did not come. */
export function failure(result: Exclude<Written, { kind: 'answered' }>): string {
  return result.kind === 'malformed' ? REFUSED(result.problem) : MODEL_FAILED;
}

/** What the self-review came to: a module to keep, or the reason there was none. */
export type Reviewed =
  | { readonly kind: 'reviewed'; readonly module: string; readonly usage: TokenUsage }
  | { readonly kind: 'dropped'; readonly error: string; readonly usage: TokenUsage }
  | { readonly kind: 'skipped'; readonly reason: string; readonly usage: TokenUsage };

const reasonOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

/**
 * The self-review of a module that passed the check: `studio-render` draws
 * five stills of it, and the model, shown them, judges them against its own
 * storyboard and answers the module again, fixed. The fixed module is kept
 * only when it passes the check too; without stills there is no review.
 */
async function reviewModule(
  { database, ports }: Pick<FreestyleDependencies, 'database' | 'ports'>,
  model: StepModel,
  ask: ScenarioAsk,
  request: FreestyleRequest,
  module: string,
): Promise<Reviewed> {
  const skipped = (reason: string, usage = NO_USAGE): Reviewed => ({
    kind: 'skipped',
    reason,
    usage,
  });
  const { renderer } = ports;
  if (renderer === undefined) return skipped('studio-render is not configured');
  const video = await freestyleVideoOf(database, ports.files, { module, request });
  if (video === undefined) return skipped('the module is empty');
  const seconds = reviewSeconds(request);
  let stills: Uint8Array[];
  try {
    stills = await renderer.stills(
      video,
      seconds.map((second) => Math.round(second * STUDIO_FPS)),
    );
  } catch (cause) {
    return skipped(`no stills: ${reasonOf(cause)}`);
  }
  const shown = stills.map((jpeg, index) => ({ second: seconds[index] ?? 0, jpeg }));
  const answer = await model.extra(freestyleReviewAsk(ask, module, shown));
  if (!answer.ok) return skipped(`the review call failed: ${answer.reason}`, answer.usage);
  const fixed = readModule(answer.text);
  const checked = checkModule(fixed);
  return checked.ok
    ? { kind: 'reviewed', module: fixed, usage: answer.usage }
    : { kind: 'dropped', error: checked.error, usage: answer.usage };
}

/**
 * The review of a new module, or why there is none, logged so a video that
 * kept its first module says why on Railway.
 */
export async function reviewed(
  dependencies: Pick<FreestyleDependencies, 'database' | 'ports'>,
  model: StepModel,
  id: string,
  ask: ScenarioAsk,
  request: FreestyleRequest,
  written: Extract<Written, { kind: 'answered' }>,
): Promise<Reviewed> {
  const cost = costUsd(written.usage);
  const review: Reviewed =
    cost > REVIEW_SKIP_ABOVE_USD
      ? {
          kind: 'skipped',
          reason: `writing cost $${cost.toFixed(3)}, above $${String(REVIEW_SKIP_ABOVE_USD)}`,
          usage: NO_USAGE,
        }
      : await reviewModule(dependencies, model, ask, request, written.value);
  if (review.kind === 'reviewed')
    console.info(
      `freestyle ${id}: the self-review kept the fixed module, cost $${costUsd(review.usage).toFixed(3)}`,
    );
  if (review.kind === 'skipped')
    console.warn(`freestyle ${id}: the self-review was skipped: ${review.reason}`);
  if (review.kind === 'dropped')
    console.warn(
      `freestyle ${id}: the reviewed module was dropped, the first one is kept: ${review.error}`,
    );
  return review;
}
