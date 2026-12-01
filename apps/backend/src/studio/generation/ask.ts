import {
  FORMATS,
  READINGS_PER_GENERATION,
  SCENARIOS_PER_GENERATION,
  type GenerationRequest,
  type Scenario,
} from '@slovo/contracts/studio';

import type { ScenarioAsk } from '../studio-ports';
import { IDEA_PROMPT, STYLE_PROMPT } from './style-prompt';

/** A rated Scenario of an earlier Generation: what the owner liked or not, and why. */
export interface RatingLesson {
  readonly verdict: 'good' | 'bad';
  readonly reason: string;
  readonly title: string;
  readonly caption: string;
}

/** The ratings the model learns from: the last ones, newest first. */
export const LESSONS = 20;

export type ReferenceImage = ScenarioAsk['images'][number];

export const TONE: Record<GenerationRequest['tone'], string> = {
  auto: 'pick the tone that suits the subject',
  funny: 'funny',
  warm: 'warm',
  ironic: 'ironic',
  serious: 'serious',
};
const LENGTH: Record<GenerationRequest['length'], string> = {
  short: 'about 10 seconds',
  medium: '12-15 seconds',
  long: 'about 20-25 seconds',
};
const MASCOT: Record<GenerationRequest['mascot'], string> = {
  auto: 'as much as suits the video',
  lots: 'in most scenes',
  little: 'in one or two scenes',
  none: 'not at all: every `mascot` is ""',
};

function lessons(ratings: readonly RatingLesson[]): string {
  if (ratings.length === 0) return '';
  const lines = ratings.map(
    (rating) =>
      `- ${rating.verdict === 'good' ? 'вдале' : 'невдале'}: «${rating.title}»` +
      (rating.reason === '' ? '' : ` — ${rating.reason}`) +
      (rating.caption === '' ? '' : `\n  caption: ${rating.caption.slice(0, 300)}`),
  );
  return `## The owner's last ratings (learn from them)\n\n${lines.join('\n')}\n\n`;
}

function word(lemma: string, entry: string | undefined): string {
  const data =
    entry === undefined
      ? 'Not found in our database: work from the word alone and say in `check` what to verify.'
      : `Its Entry in our database (the source of truth for meaning, stress and examples):\n${entry}`;
  return `## The word\n\n«${lemma}»\n${data}\n\n`;
}

function references(request: GenerationRequest, images: number): string {
  const links = request.references.flatMap((reference) =>
    reference.kind === 'link'
      ? [`- ${reference.url}${reference.note === '' ? '' : ` — ${reference.note}`}`]
      : [],
  );
  const parts = [
    images > 0
      ? `The ${String(images)} images above are references (pictures, or frames of a reference video one per second): take their mood, pace and ideas, never their text or faces.`
      : '',
    links.length > 0
      ? `Links the owner noted (you cannot open them; go by the notes):\n${links.join('\n')}`
      : '',
  ].filter(Boolean);
  return parts.length === 0 ? '' : `## References\n\n${parts.join('\n\n')}\n\n`;
}

/** The ask of a Generation about the owner's idea: three Readings, no ratings of word videos. */
export function ideaAsk(input: {
  readonly request: GenerationRequest;
  readonly idea: string;
  readonly images: readonly ReferenceImage[];
}): ScenarioAsk {
  const { request } = input;
  const prompt =
    `## The idea\n\n${input.idea}\n\n` +
    references(request, input.images.length) +
    `## The task\n\nWrite ${String(READINGS_PER_GENERATION)} readings of the idea.\n` +
    `Tone: ${TONE[request.tone]}. Length: what the idea names, else ${LENGTH[request.length]}.` +
    (request.notes === '' ? '' : `\nThe owner's notes: ${request.notes}`);
  return { system: IDEA_PROMPT, prompt, images: input.images };
}

/** The ask of a Generation about a Word: three Scenarios. */
export function generationAsk(input: {
  readonly request: GenerationRequest;
  readonly lemma: string;
  readonly entry: string | undefined;
  readonly ratings: readonly RatingLesson[];
  readonly images: readonly ReferenceImage[];
}): ScenarioAsk {
  const { request } = input;
  const format =
    request.format === 'auto'
      ? 'Pick a fitting format for each Scenario.'
      : `Every Scenario is the format \`${request.format}\` («${FORMATS[request.format].name}»).`;
  const prompt =
    lessons(input.ratings) +
    word(input.lemma, input.entry) +
    references(request, input.images.length) +
    `## The task\n\nWrite ${String(SCENARIOS_PER_GENERATION)} Scenarios. ${format}\n` +
    `Tone: ${TONE[request.tone]}. Length: ${LENGTH[request.length]}. Рупор: ${MASCOT[request.mascot]}.` +
    (request.notes === '' ? '' : `\nThe owner's notes: ${request.notes}`);
  return { system: STYLE_PROMPT, prompt, images: input.images };
}

/** The ask of «Попросити Claude»: one Scenario rewritten as the owner asks. */
export function rewriteAsk(input: {
  readonly lemma: string;
  readonly entry: string | undefined;
  readonly ratings: readonly RatingLesson[];
  readonly scenario: Scenario;
  readonly instruction: string;
}): ScenarioAsk {
  const prompt =
    lessons(input.ratings) +
    word(input.lemma, input.entry) +
    `## The Scenario\n\n${JSON.stringify(input.scenario)}\n\n` +
    `## The task\n\nRewrite this one Scenario as the owner asks, keeping what the ask does not touch:\n${input.instruction}\n` +
    'Answer {"scenarios": [the one rewritten Scenario]}.';
  return { system: STYLE_PROMPT, prompt, images: [] };
}

/** What a Generation's answer holds: the key of its list and the name of one item. */
export const ANSWERS = {
  scenarios: 'Scenario',
  readings: 'Reading',
} as const;

/** The ask that follows a reply with too few items in it: the same ask, told what went wrong. */
export function repairAsk(
  ask: ScenarioAsk,
  reply: string,
  wanted: number,
  key: keyof typeof ANSWERS = 'scenarios',
): ScenarioAsk {
  return {
    ...ask,
    prompt:
      `${ask.prompt}\n\n## Your last answer could not be read\n\n${reply.slice(0, 4000)}\n\n` +
      `Answer again with JSON only: {"${key}": [${String(wanted)} ${ANSWERS[key]} object${wanted === 1 ? '' : 's'}]}.`,
  };
}
