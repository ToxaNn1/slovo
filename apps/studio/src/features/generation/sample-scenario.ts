import type { Format, GenerationRequest, Scenario } from '@slovo/contracts/studio';

const FORMATS_BY_INDEX: readonly Format[] = ['missing', 'guess', 'stress'];

/** What a Generation is about, as the owner reads it. */
export const subjectText = (request: GenerationRequest) =>
  request.subject.kind === 'word' ? request.subject.lemma : request.subject.text;

/**
 * A plain Scenario for the fake API: the subject in a shout, its meaning and
 * the end, so the studio is usable without the backend.
 */
export function sampleScenario(request: GenerationRequest, index: number): Scenario {
  const subject = subjectText(request);
  return {
    title: `Варіант ${String(index + 1)}: ${subject}`.slice(0, 120),
    format: FORMATS_BY_INDEX[index] ?? 'missing',
    why: 'Коротко і з Рупором у кутку.',
    check: 'Значення і наголос.',
    theme: 'light',
    bed: 'pad',
    scenes: [
      {
        type: 'shout',
        text: subject.slice(0, 220),
        sub: '',
        options: [],
        correct: 0,
        dur: 2.5,
        mascot: 'shouts',
        sounds: [],
      },
      {
        type: 'meaning',
        text: 'Що це означає',
        sub: '',
        options: [],
        correct: 0,
        dur: 4,
        mascot: 'waits',
        sounds: [],
      },
      {
        type: 'end',
        text: 'Рупор',
        sub: '',
        options: [],
        correct: 0,
        dur: 3,
        mascot: 'celebrates',
        sounds: [],
      },
    ],
    caption: `Слово дня: ${subject}`.slice(0, 2200),
    hashtags: ['#рупор', '#рідкісніслова'],
    emoji: [],
    music: null,
  };
}
