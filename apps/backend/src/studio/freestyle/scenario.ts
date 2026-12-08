import {
  FORMATS,
  FREESTYLE_MAX_SECONDS,
  FREESTYLE_MIN_SECONDS,
  scenarioSeconds,
  type FreestyleRequest,
  type GenerationRequest,
  type Scenario,
} from '@slovo/contracts/studio';

import { TONE } from '../generation/ask';

/** The longest prompt a free-style video takes (`FreestyleRequestSchema`). */
const PROMPT_CHARACTERS = 2000;
/** The longest Побажання and scene line a Scenario's video prompt quotes. */
const NOTES_CHARACTERS = 500;
const SCENE_CHARACTERS = 160;

const MASCOT: Record<GenerationRequest['mascot'], string> = {
  auto: 'as much as suits the video',
  lots: 'in most beats',
  little: 'in one or two beats',
  none: 'not at all',
};

function beats(scenario: Scenario): string[] {
  let at = 0;
  return scenario.scenes.map((scene) => {
    const from = at;
    at += scene.dur;
    const options = scene.options.length > 0 ? ` [${scene.options.join(' / ')}]` : '';
    const line = `${scene.text}${scene.sub === '' ? '' : ` — ${scene.sub}`}${options}`;
    return `- ${String(Math.round(from * 10) / 10)}–${String(Math.round(at * 10) / 10)} s: ${line.slice(0, SCENE_CHARACTERS)}`;
  });
}

/**
 * The free-style video of a word Generation's Scenario: its word, Entry,
 * tone, format and the owner's Побажання become the prompt, its post goes
 * with the video, and it is drawn in our style with the SLOVO end card. The
 * prompt's first line is the word, which the group post names it by.
 */
export function scenarioFreestyle(input: {
  readonly request: GenerationRequest;
  readonly lemma: string;
  readonly entry: string | undefined;
  readonly scenario: Scenario;
}): FreestyleRequest {
  const { request, lemma, entry, scenario } = input;
  const notes = request.notes.slice(0, NOTES_CHARACTERS);
  const head = [
    lemma,
    '',
    `A word video for SLOVO about the rare Ukrainian word «${lemma}».`,
    `Tone: ${TONE[request.tone]}. Format: «${FORMATS[scenario.format].name}». Рупор: ${MASCOT[request.mascot]}.`,
    ...(notes === '' ? [] : [`The owner's wishes: ${notes}`]),
    '',
    `The Scenario «${scenario.title}», beat by beat:`,
    ...beats(scenario),
    '',
    'Take every number, date and fact from the Scenario and the Entry; never invent one.',
  ].join('\n');
  const data =
    entry === undefined
      ? 'The word is not in our database: keep to the Scenario.'
      : `The Entry (the source of truth for meaning, stress and examples): ${entry}`;
  return {
    prompt: `${head}\n${data}`.slice(0, PROMPT_CHARACTERS).trim(),
    seconds: Math.round(
      Math.min(FREESTYLE_MAX_SECONDS, Math.max(FREESTYLE_MIN_SECONDS, scenarioSeconds(scenario))),
    ),
    size: '9:16',
    screenshots: [],
    endCard: true,
    look: 'slovo',
    post: { caption: scenario.caption, hashtags: scenario.hashtags, emoji: scenario.emoji },
  };
}
