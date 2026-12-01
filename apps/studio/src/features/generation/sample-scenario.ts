import {
  type Format,
  type GenerationRequest,
  type Reading,
  READING_SECONDS,
  type Scenario,
} from '@slovo/contracts/studio';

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

/** A plain Reading of an idea for the fake API, so the Readings page works without the backend. */
export function sampleReading(request: GenerationRequest, index: number): Reading {
  const subject = subjectText(request);
  return {
    title: `Прочитання ${String(index + 1)}: ${subject}`.slice(0, 120),
    story: `Кадр за кадром: ${subject}. Наприкінці глядач бачить, до чого це було.`.slice(0, 600),
    seconds: READING_SECONDS + index - 1,
    caption: `${subject} — а ти помічав таке?`.slice(0, 2200),
    hashtags: ['#slovo', '#ідея'],
    emoji: ['✨'],
    look: 'clean',
  };
}
