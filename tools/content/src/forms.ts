/**
 * `pnpm content forms`: the verb aspect and the plural-only mark the
 * dictionary suggests for each Word draft, for the agent to confirm before
 * `add`. It reads the drafts and writes nothing: the content rules refuse a
 * verb without an aspect, and the agent sets what the report says.
 */
import type { PartOfSpeech } from '@slovo/contracts';
import type { FormSuggestion } from '@slovo/sourcing';

import type { Draft } from './input';

type Suggest = (word: { lemma: string; partOfSpeech: PartOfSpeech }) => FormSuggestion;

interface Line {
  readonly to: 'set' | 'confirm' | 'check';
  readonly text: string;
}

/** What the report says of one draft; nothing when it fits the dictionary or is no verb or noun. */
function lineOf({ draft }: Draft, suggest: Suggest): Line | undefined {
  const { lemma, partOfSpeech, aspect, gender } = draft;
  if (typeof lemma !== 'string' || (partOfSpeech !== 'verb' && partOfSpeech !== 'noun')) {
    return undefined;
  }
  const suggestion = suggest({ lemma, partOfSpeech });
  if ('doubt' in suggestion) {
    return { to: 'check', text: `check by hand on goroh.pp.ua: ${suggestion.doubt}` };
  }
  if ('aspect' in suggestion) {
    if (aspect === undefined) return { to: 'set', text: `set aspect "${suggestion.aspect}"` };
    if (aspect === suggestion.aspect) return undefined;
    return {
      to: 'confirm',
      text: `aspect ${JSON.stringify(aspect)}, the dictionary says "${suggestion.aspect}": confirm one`,
    };
  }
  if (!('pluralOnly' in suggestion)) return undefined;
  const marked = gender === 'plural-only';
  if (suggestion.pluralOnly === marked) return undefined;
  return suggestion.pluralOnly
    ? { to: 'set', text: 'set gender "plural-only"' }
    : {
        to: 'confirm',
        text: 'gender "plural-only", the dictionary gives it a singular: confirm one',
      };
}

/** The report's lines: one per draft to act on, then the counts. */
export function formReport(drafts: readonly Draft[], suggest: Suggest): string[] {
  const lines = drafts.flatMap((draft) => {
    const line = lineOf(draft, suggest);
    return line === undefined
      ? []
      : [{ ...line, file: draft.file, lemma: String(draft.draft['lemma']) }];
  });
  const count = (to: Line['to']) => String(lines.filter((line) => line.to === to).length);
  return [
    ...lines.map(({ file, lemma, text }) => `${file}: ${lemma}: ${text}`),
    `${String(drafts.length)} drafts: ${count('set')} to set, ${count('confirm')} to confirm, ${count('check')} to check by hand.`,
  ];
}
