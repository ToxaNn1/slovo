import {
  parseStandardExample,
  SHORT_DEFINITION_MAX_LENGTH,
  STRESS_MARK,
  type Correction,
  type EditionConfig,
  type Entry,
  type Idiom,
  type Word,
} from '@slovo/contracts';

import type { Authored, Refusal, RuleName } from './refusal';

/**
 * What one Word is told by: its Lemma and its trimmed primary Definition. Two
 * Words with one key are one Word authored twice; homonyms differ in the
 * Definition. The build and the sourcing run both compare Words by it.
 */
export function wordKey(lemma: string, primaryDefinition: string): string {
  return JSON.stringify([lemma, primaryDefinition.trim()]);
}

/**
 * Checks that each Stress position of a text falls on one of its letters, and
 * on a vowel when the Edition marks Stress; `fail` gets the index of each
 * position that does not, and why.
 */
export function checkStress(
  config: EditionConfig,
  { text, stress, named }: { text: string; stress: readonly number[]; named: string },
  fail: (index: number, message: string) => void,
): void {
  const { stress: trait } = config.languageTraits;
  const letters = Array.from(text);
  stress.forEach((position, index) => {
    const letter = letters[position];
    if (letter === undefined) {
      fail(
        index,
        `Position ${String(position)} is out of range for the ${String(letters.length)}-letter ${named}`,
      );
    } else if (trait.marked && !trait.vowels.includes(letter.toLocaleLowerCase(config.locale))) {
      fail(index, `Position ${String(position)} is "${letter}", not a vowel`);
    }
  });
}

/**
 * A text as the Comparison Key of a Definition writes it (CONTEXT.md): case
 * folded by the Edition's sort locale, Stress marks out, each character the
 * Edition reads as an apostrophe written as its first, every run of spaces
 * one. The Core gives the app the same key; the content rules import no Core
 * (ADR 0090), so they hold these few lines of their own.
 */
function definitionKey({ languageTraits }: EditionConfig, text: string): string {
  const { apostrophes = [], sortLocale } = languageTraits;
  const [apostrophe] = apostrophes;
  const plain = text
    .normalize('NFD')
    .replaceAll(STRESS_MARK, '')
    .normalize('NFC')
    .toLocaleLowerCase(sortLocale);
  return Array.from(plain, (character) =>
    apostrophe !== undefined && apostrophes.includes(character) ? apostrophe : character,
  )
    .join('')
    .replace(/\s+/gu, ' ')
    .trim();
}

/**
 * Whether `text` holds `word` whole, by the Comparison Key of a Definition: a
 * longer word that only begins or ends with it, a cognate, does not count.
 */
function holdsWord(config: EditionConfig, text: string, word: string): boolean {
  const key = definitionKey(config, text);
  const part = definitionKey(config, word);
  const apostrophes = config.languageTraits.apostrophes ?? [];
  const wordCharacter = (character: string | undefined) =>
    character !== undefined &&
    (/[\p{L}\p{M}\p{N}]/u.test(character) || apostrophes.includes(character));
  let at = key.indexOf(part);
  while (at !== -1) {
    if (!wordCharacter(key[at - 1]) && !wordCharacter(key[at + part.length])) return true;
    // The next whole word starts past the end of this one, so each character is read once.
    while (wordCharacter(key[at])) at += 1;
    if (at >= key.length) return false;
    at = key.indexOf(part, at + 1);
  }
  return false;
}

/**
 * The checks the schema can't make on one Entry alone: they need the Edition
 * config or the other Entries. The rules of one Entry alone run on the Entries
 * whose file `checksFile` takes, all by default; the rules across Entries run on all.
 */
export function checkEntries(
  config: EditionConfig,
  words: readonly Authored<Word>[],
  corrections: readonly Authored<Correction>[],
  idioms: readonly Authored<Idiom>[],
  checksFile: (file: string) => boolean = () => true,
): Refusal[] {
  const errors: Refusal[] = [];
  const {
    stress: stressTrait,
    alphabet,
    lemmaPunctuation = [],
    expressionPunctuation = [],
  } = config.languageTraits;
  // Longest first, so a letter written with several characters wins over its first character.
  const lemmaTokens = [...alphabet, ...lemmaPunctuation].toSorted((a, b) => b.length - a.length);
  const categoryIds = new Set(config.categories.map((category) => category.id));
  const subcategoryIds = new Map(
    config.categories.map(({ id, subcategories = [] }) => [
      id,
      new Set(subcategories.map((sub) => sub.id)),
    ]),
  );
  const correctionCategoryIds = new Set(config.correctionCategories.map(({ id }) => id));
  const categoriesRequiringHistory = new Set(config.categoriesRequiringHistory);
  const originCodes = new Set(config.originLanguages.map(({ code }) => code));
  const correctionIds = new Set(corrections.map(({ entry }) => entry.id));
  const wordIds = new Set(words.map(({ entry }) => entry.id));
  const fileById = new Map<string, string>();

  for (const { file, entry } of [...words, ...corrections, ...idioms]) {
    const firstFile = fileById.get(entry.id);
    if (firstFile === undefined) {
      fileById.set(entry.id, file);
    } else {
      const message = `Duplicate id, already used in ${firstFile}`;
      errors.push({ rule: 'duplicate-id', file, entryId: entry.id, field: 'id', message });
    }
  }

  // Homonyms are separate Words with their own Definitions, so two live Words
  // with the same Lemma and primary Definition are one Word authored twice.
  const wordByLemmaAndDefinition = new Map<string, Authored<Word>>();

  for (const { file, entry: word } of words) {
    const fail = (rule: RuleName, field: string, message: string) => {
      errors.push({ rule, file, entryId: word.id, field, message });
    };

    const stray = checksFile(file)
      ? strayCharacter(word.lemma.toLocaleLowerCase(config.locale), lemmaTokens)
      : undefined;
    if (stray !== undefined) {
      const code = codePointLabel(stray);
      fail(
        'stray-character',
        'lemma',
        /\p{M}/u.test(stray)
          ? `Holds the combining mark ${code}: mark Stress in the stress field and write every letter whole`
          : `"${stray}" (${code}) is not a letter of the alphabet or punctuation the Edition allows`,
      );
    }

    if (!word.retired) {
      const key = wordKey(word.lemma.toLocaleLowerCase(config.locale), word.primaryDefinition);
      const first = wordByLemmaAndDefinition.get(key);
      if (first === undefined) {
        wordByLemmaAndDefinition.set(key, { file, entry: word });
      } else if (first.entry.id !== word.id) {
        fail(
          'unique-lemma',
          'primaryDefinition',
          `Same Lemma and primary Definition as ${first.entry.id} in ${first.file}: author it once, or retire one of them`,
        );
      }
    }

    word.correctionIds.forEach((id, index) => {
      if (!correctionIds.has(id)) {
        fail('word-correction', `correctionIds.${String(index)}`, `Unknown Correction "${id}"`);
      }
    });

    // The replacing Word may itself be Retired later, so it only has to exist (ADR 0214).
    if (word.replacedBy !== undefined && !wordIds.has(word.replacedBy)) {
      fail('replaced-by', 'replacedBy', `Unknown Word "${word.replacedBy}"`);
    }

    if (!checksFile(file)) continue;

    // A Distractor fits the answer's aspect, so a new verb can never miss it.
    if (word.partOfSpeech === 'verb' && word.aspect === undefined && !word.retired) {
      fail('word-aspect', 'aspect', 'Required for a verb: perfective, imperfective or both');
    }

    if (!categoryIds.has(word.categoryId)) {
      fail('word-category', 'categoryId', `Unknown Category "${word.categoryId}"`);
    }

    // A Word's Subcategory is one of its own Category's (ADR 0239); none is valid.
    if (
      word.subcategoryId !== undefined &&
      subcategoryIds.get(word.categoryId)?.has(word.subcategoryId) !== true
    ) {
      fail(
        'subcategory',
        'subcategoryId',
        `Subcategory "${word.subcategoryId}" is not of the Category "${word.categoryId}"`,
      );
    }

    if (word.history === undefined && categoriesRequiringHistory.has(word.categoryId)) {
      fail(
        'category-history',
        'history',
        `Required: Category "${word.categoryId}" requires history`,
      );
    }

    if (word.origin !== undefined && !originCodes.has(word.origin)) {
      fail(
        'word-origin',
        'origin',
        `Unknown origin language "${word.origin}": the Edition's originLanguages list no such code`,
      );
    }

    if (holdsWord(config, word.primaryDefinition, word.lemma)) {
      // A game asks the Word from its Definition, so the Definition never names it.
      fail(
        'definition-lemma',
        'primaryDefinition',
        `Holds the Lemma "${word.lemma}", which gives the answer away`,
      );
    }

    if (word.shortDefinition !== undefined) {
      const failShort = (message: string) => {
        fail('short-definition', 'shortDefinition', message);
      };
      const length = Array.from(word.shortDefinition).length;
      const primaryLength = Array.from(word.primaryDefinition).length;
      if (length > SHORT_DEFINITION_MAX_LENGTH) {
        failShort(
          `Holds ${String(length)} characters: a Short Definition holds ${String(SHORT_DEFINITION_MAX_LENGTH)} or fewer`,
        );
      }
      if (
        definitionKey(config, word.shortDefinition) ===
        definitionKey(config, word.primaryDefinition)
      ) {
        failShort('Same text as the primary Definition: word it anew, shorter');
      } else if (primaryLength <= SHORT_DEFINITION_MAX_LENGTH) {
        failShort(
          `Not allowed: the primary Definition holds ${String(primaryLength)} characters, and only one over ${String(SHORT_DEFINITION_MAX_LENGTH)} has a Short Definition`,
        );
      }
      if (definitionKey(config, word.shortDefinition).includes(definitionKey(config, word.lemma))) {
        failShort(`Holds the Lemma "${word.lemma}", which gives the answer away`);
      }
    }

    if (!stressTrait.marked) {
      if (word.stress.length > 0)
        fail('marks-stress', 'stress', 'Not allowed: the Edition does not mark Stress');
      continue;
    }
    if (word.stress.length === 0) {
      fail('marks-stress', 'stress', 'Required: the Edition marks Stress');
      continue;
    }
    checkStress(
      config,
      { text: word.lemma, stress: word.stress, named: 'Lemma' },
      (index, message) => {
        fail('stress', `stress.${String(index)}`, message);
      },
    );
  }

  // An expression holds words, so it may also hold a space, its letters in
  // either case, such as a place name's capital, and the Edition's
  // expression punctuation, such as a proverb's comma.
  const expressionTokens = [
    ...alphabet.flatMap((letter) => [letter, letter.toLocaleUpperCase(config.locale)]),
    ...lemmaPunctuation,
    ...expressionPunctuation,
    ' ',
  ].toSorted((a, b) => b.length - a.length);
  // A live Idiom's expression, in lower case, names one Idiom only.
  const idiomByExpression = new Map<string, Authored<Idiom>>();

  for (const { file, entry: idiom } of idioms) {
    const fail = (rule: RuleName, message: string) => {
      errors.push({ rule, file, entryId: idiom.id, field: 'expression', message });
    };

    const stray = checksFile(file) ? strayCharacter(idiom.expression, expressionTokens) : undefined;
    if (stray !== undefined) {
      fail(
        'stray-character',
        `"${stray}" (${codePointLabel(stray)}) is not a letter of the alphabet, punctuation or space the Edition allows`,
      );
    }

    if (!idiom.retired) {
      const expression = idiom.expression.toLocaleLowerCase(config.locale);
      const first = idiomByExpression.get(expression);
      if (first === undefined) {
        idiomByExpression.set(expression, { file, entry: idiom });
      } else if (first.entry.id !== idiom.id) {
        fail(
          'unique-expression',
          `Same expression as ${first.entry.id} in ${first.file}: author it once, or retire one of them`,
        );
      }
    }
  }

  for (const { file, entry: correction } of corrections) {
    if (!checksFile(file)) continue;
    const fail = (rule: RuleName, field: string, message: string) => {
      errors.push({ rule, file, entryId: correction.id, field, message });
    };
    if (!correctionCategoryIds.has(correction.categoryId)) {
      fail('correction-category', 'categoryId', `Unknown Category "${correction.categoryId}"`);
    }
    const texts: readonly (readonly [field: string, text: string])[] = [
      ['nonStandardForm', correction.nonStandardForm],
      ...correction.standardEquivalents.map(
        (text, index) => [`standardEquivalents.${String(index)}`, text] as const,
      ),
      ['explanation', correction.explanation],
      ['examplePair.nonStandard', correction.examplePair.nonStandard],
      ['examplePair.standard', correction.examplePair.standard],
      ...(correction.distractors ?? []).map(
        (text, index) => [`distractors.${String(index)}`, text] as const,
      ),
    ];

    if (correction.distractors !== undefined && correction.correctionType === 'wrongStress') {
      fail(
        'correction-distractor',
        'distractors',
        'Not allowed: a stress trap is never asked in «Обери правильне»',
      );
    }
    // A Distractor is wrong in the sentence: never a form of the Correction itself.
    const standard = parseStandardExample(correction.examplePair.standard);
    const ownForms = [
      correction.nonStandardForm,
      ...correction.standardEquivalents,
      ...(standard.kind === 'marked'
        ? [
            standard.segments
              .filter(({ kind }) => kind === 'standardForm')
              .map(({ text }) => text)
              .join(' '),
          ]
        : []),
    ].map((text) => definitionKey(config, text));
    correction.distractors?.forEach((distractor, index) => {
      if (ownForms.includes(definitionKey(config, distractor))) {
        fail(
          'correction-distractor',
          `distractors.${String(index)}`,
          `"${distractor}" is a form of the Correction itself, not a wrong option`,
        );
      }
    });

    if (correction.correctionType !== 'wrongStress') {
      for (const [field, text] of texts) {
        if (text.includes(STRESS_MARK)) {
          fail(
            'wrong-stress',
            field,
            'Not allowed: only a wrong-stress Correction writes Stress marks',
          );
        }
      }
      continue;
    }
    if (!stressTrait.marked) {
      fail('marks-stress', 'correctionType', 'Not allowed: the Edition does not mark Stress');
      continue;
    }

    // A stress trap's forms carry their Stress: a mark after a vowel in each.
    const forms = texts.slice(0, 1 + correction.standardEquivalents.length);
    for (const [field, text] of forms) {
      if (!text.includes(STRESS_MARK)) {
        fail(
          'wrong-stress',
          field,
          'Required: a wrong-stress Correction writes a Stress mark in each form',
        );
        continue;
      }
      const characters = Array.from(text);
      characters.forEach((character, index) => {
        if (character !== STRESS_MARK) return;
        const letter = characters[index - 1];
        if (
          letter === undefined ||
          !stressTrait.vowels.includes(letter.toLocaleLowerCase(config.locale))
        ) {
          fail('wrong-stress', field, `The Stress mark follows "${letter ?? ''}", not a vowel`);
        }
      });
    }

    // The two forms are one word said two ways, so only their Stress differs.
    const sameWord = (text: string) =>
      text.replaceAll(STRESS_MARK, '').toLocaleLowerCase(config.locale);
    const nonStandard = sameWord(correction.nonStandardForm);
    correction.standardEquivalents.forEach((equivalent, index) => {
      if (sameWord(equivalent) !== nonStandard) {
        fail(
          'wrong-stress',
          `standardEquivalents.${String(index)}`,
          "A wrong-stress Correction's forms differ only in their Stress marks",
        );
      }
    });
  }
  return errors;
}

const SCRIPTS = ['Latin', 'Cyrillic', 'Greek', 'Armenian', 'Georgian', 'Hebrew', 'Arabic'].map(
  (name) => ({ name, pattern: new RegExp(`\\p{Script=${name}}`, 'u') }),
);

/** A letter of any of the scripts. */
const ANY_SCRIPT = new RegExp(SCRIPTS.map(({ name }) => `\\p{Script=${name}}`).join('|'), 'u');

/** By script, a word with no letter of the other scripts. */
const ONLY_SCRIPT = new Map(
  SCRIPTS.map(({ name }) => {
    const others = SCRIPTS.filter((other) => other.name !== name)
      .map((other) => `\\p{Script=${other.name}}`)
      .join('');
    return [name, new RegExp(`^[^${others}]*$`, 'u')];
  }),
);

/**
 * The fields the script check leaves out. A Lemma and an Idiom's expression
 * hold only the Edition's alphabet, which is checked already. The etymology
 * quotes forms of other languages in their scholarly spelling, such as
 * Proto-Slavic *světъ with its Cyrillic yer.
 */
const UNCHECKED_SCRIPT_FIELDS = new Set(['lemma', 'expression', 'etymology']);

/**
 * The words of an Entry's text that mix letters of two scripts, such as a Latin
 * "i" copied into a Cyrillic word: they look right but break search and screen
 * readers. Each comes as its dotted field and the message.
 */
/** The mixed-script words of the records whose file `checksFile` takes: Entries of every kind. */
export function checkMixedScript(
  records: readonly Authored<Entry>[],
  checksFile: (file: string) => boolean,
): Refusal[] {
  return records.flatMap(({ file, entry }) =>
    checksFile(file)
      ? mixedScriptWords(entry).map(([field, message]) => ({
          rule: 'mixed-script' as const,
          file,
          entryId: entry.id,
          field,
          message,
        }))
      : [],
  );
}

function mixedScriptWords(entry: Entry): [field: string, message: string][] {
  const found: [string, string][] = [];
  const visit = (value: unknown, field: string) => {
    if (typeof value === 'string') {
      const words = (value.match(/[\p{L}\p{M}]+/gu) ?? []).map(scriptedWord);
      words.forEach(({ word, main, stray, single }, index) => {
        const before = words[index - 1]?.main;
        const after = words[index + 1]?.main;
        if (stray !== undefined) {
          found.push([
            field,
            `The word "${word}" mixes ${main ?? ''} and ${stray.script} letters (${letterLabel(stray.letter)}): write each word in one script`,
          ]);
        } else if (
          // A one-letter word, such as a Latin "i" for the conjunction, in another script than the words around it.
          single &&
          before !== undefined &&
          before === after &&
          before !== main
        ) {
          found.push([
            field,
            `The word "${word}" stands in ${main ?? ''} between ${before} words (${letterLabel(word)}): write each word in one script`,
          ]);
        }
      });
    } else if (Array.isArray(value)) {
      value.forEach((item, index) => {
        visit(item, `${field}.${String(index)}`);
      });
    } else if (typeof value === 'object' && value !== null) {
      for (const [key, item] of Object.entries(value)) {
        if (field === '' && UNCHECKED_SCRIPT_FIELDS.has(key)) continue;
        visit(item, field === '' ? key : `${field}.${key}`);
      }
    }
  };
  visit(entry, '');
  return found;
}

/**
 * A word's script, the one most of its letters are in (the first letter's on a
 * tie), its first letter in another script, and whether it has one letter only.
 * Letters of no script the check knows, such as combining marks, don't count.
 */
function scriptedWord(word: string): {
  word: string;
  main: string | undefined;
  stray: { letter: string; script: string } | undefined;
  single: boolean;
} {
  // Most words are in one script: two regex tests tell them apart from the rest.
  const first = ANY_SCRIPT.exec(word);
  if (first === null) return { word, main: undefined, stray: undefined, single: false };
  const script = scriptOf(first[0]);
  if (script !== undefined && ONLY_SCRIPT.get(script)?.test(word) === true) {
    const single = !ANY_SCRIPT.test(word.slice(first.index + first[0].length));
    return { word, main: script, stray: undefined, single };
  }
  const letters = Array.from(word).flatMap((letter) => {
    const scriptOfLetter = scriptOf(letter);
    return scriptOfLetter === undefined ? [] : [{ letter, script: scriptOfLetter }];
  });
  const counts = new Map<string, number>();
  for (const letter of letters) counts.set(letter.script, (counts.get(letter.script) ?? 0) + 1);
  let main: string | undefined;
  for (const [name, count] of counts) {
    if (main === undefined || count > (counts.get(main) ?? 0)) main = name;
  }
  const stray = letters.find((letter) => letter.script !== main);
  return { word, main, stray, single: letters.length === 1 };
}

function scriptOf(letter: string): string | undefined {
  return SCRIPTS.find(({ pattern }) => pattern.test(letter))?.name;
}

function letterLabel(letter: string): string {
  return `"${letter}" ${codePointLabel(letter)}`;
}

/** The first character of the text that no token covers, reading the tokens off from the start. */
function strayCharacter(text: string, tokens: readonly string[]): string | undefined {
  let rest = text;
  while (rest !== '') {
    const token = tokens.find((candidate) => rest.startsWith(candidate));
    if (token === undefined) return Array.from(rest)[0];
    rest = rest.slice(token.length);
  }
  return undefined;
}

/** A character's Unicode code point, such as U+0301. */
function codePointLabel(character: string): string {
  const hex = (character.codePointAt(0) ?? 0).toString(16).toUpperCase();
  return `U+${hex.padStart(4, '0')}`;
}
