/** «1 знак», «2 знаки», «5 знаків». */
function characters(count: string): string {
  const value = Number(count);
  const last = value % 10;
  const teen = value % 100 >= 11 && value % 100 <= 14;
  if (last === 1 && !teen) return `${count} знак`;
  if (last >= 2 && last <= 4 && !teen) return `${count} знаки`;
  return `${count} знаків`;
}

/** The Short Definition's refusals of `@slovo/content-rules`, in the owner's words. */
const SHORT_DEFINITION: readonly (readonly [RegExp, (match: RegExpMatchArray) => string])[] = [
  [
    /^Holds (\d+) characters: a Short Definition holds (\d+) or fewer$/,
    ([, length = '', max = '']) =>
      `${characters(length)}: коротке тлумачення має ${characters(max)} або менше.`,
  ],
  [
    /^Same text as the primary Definition/,
    () => 'Збігається з основним тлумаченням: сформулюйте наново й коротше.',
  ],
  [
    /^Not allowed: the primary Definition holds (\d+) characters, and only one over (\d+) has a Short Definition$/,
    ([, length = '', max = '']) =>
      `Не потрібне: основне тлумачення має ${characters(length)}, а коротке буває лише в основного довшого за ${characters(max)}.`,
  ],
  [
    /^Holds the Lemma "(.*)", which gives the answer away$/,
    ([, lemma = '']) => `Містить лему «${lemma}» і так видає відповідь.`,
  ],
];

/**
 * What the owner reads of a refused content rule: the Short Definition's own
 * refusals in Ukrainian, any other as the rule's name and its message.
 */
export function ruleText(rule: string, message: string): string {
  if (rule === 'short-definition') {
    for (const [pattern, text] of SHORT_DEFINITION) {
      const match = message.match(pattern);
      if (match !== null) return text(match);
    }
  }
  return `${rule}: ${message}`;
}
