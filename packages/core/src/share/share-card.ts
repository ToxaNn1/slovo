import { dateParts, fill, pluralCount, type EditionStrings, type Plural } from '@slovo/contracts';

import type { AnyEntryCard } from '../feed/entry-feed-card';
import { isTodaysWordOfTheDay } from '../feed/feed';
import { parseLocalDate, type LocalDate } from '../local-date';
import type { BadgeState } from '../progress/badges';
import type { LevelState } from '../progress/levels';
import type { WeeklyRecapModel } from '../feed/weekly-recap';
import { wordGrammarText } from '../entries/part-of-speech';
import type { Clock } from '../ports';
import { sentences } from '../sentences';
import { withoutStress } from '../entries/stress';
import { stressLabel } from '../entries/stress-label';
import type { VocabularySizeKept } from '../vocabulary-size/records';
import { estimateText, totalText } from '../vocabulary-size/vocabulary-size-texts';

/** How many members of a Synonym Row its Share Card shows. */
const SHARED_MEMBERS = 6;
/** What ends the members of a Synonym Row that has more than its Share Card shows. */
const MORE_MEMBERS = '…';

/**
 * What a Share Card shows: an Entry's card, a Weekly Recap, progress (a Level
 * reached, a Badge earned, a Streak milestone).
 * Dates are local, `YYYY-MM-DD`.
 */
export type ShareCardSubject =
  | {
      /**
       * The Entry's card, as the Core built it for the Feed. The card of
       * today's Word of the Day says so in its overline in place of the
       * Category.
       */
      readonly card: AnyEntryCard;
    }
  | {
      readonly recap: WeeklyRecapModel;
      /** Whether the reader hides the Streak, which the card then leaves out as the recap's card does. */
      readonly hideStreak: boolean;
    }
  | { readonly level: Pick<LevelState, 'level' | 'name'>; readonly date: string }
  | { readonly badge: Extract<BadgeState, { readonly earned: true }> }
  | { readonly streak: number; readonly date: string }
  | {
      /** A Vocabulary Size Test's result, on the day it was taken. */
      readonly vocabularySize: Pick<VocabularySizeKept, 'estimate' | 'total' | 'date'>;
    };

/**
 * The blocks of a Share Card, by what it shows, each text final, with its
 * Stress where the card draws it.
 */
export type ShareCardBody =
  | {
      readonly kind: 'word';
      /** The Lemma with Stress. */
      readonly lemma: string;
      /** The part of speech with gender and registers, in the short form («ім., ж. р. · розм.»). */
      readonly grammar: string;
      readonly definition: string;
    }
  | {
      readonly kind: 'idiom';
      readonly expression: string;
      readonly definition: string;
      /** A place name's etymology, under «Походження»; undefined for any other Idiom. */
      readonly etymology: string | undefined;
    }
  | {
      readonly kind: 'correction';
      readonly nonStandardForm: string;
      /** The main standard equivalent. */
      readonly standardForm: string;
    }
  | {
      readonly kind: 'synonymRow';
      readonly dominant: string;
      readonly meaning: string;
      /** The first 6 members, in the row's order, ending in «…» when the row has more. */
      readonly members: string;
    }
  | {
      readonly kind: 'tip';
      readonly title: string;
      readonly nonStandardForm: string | undefined;
      readonly standardForm: string;
    }
  | {
      readonly kind: 'weeklyRecap';
      /** «Мій тиждень у SLOVO». */
      readonly title: string;
      /**
       * Seen, saved, Known (when the recap has it), the Streak (when shown),
       * the XP and the goal days (when the recap has them), in this order.
       * The goal days are the days of the week that met their Daily Goal,
       * drawn as seven dots rather than a number.
       */
      readonly numbers: readonly (
        | { readonly label: string; readonly count: number }
        | { readonly label: string; readonly weekDays: number }
      )[];
    }
  | {
      /** A Level reached, a Badge earned, a Streak milestone or a Vocabulary Size Test's result. */
      readonly kind: 'milestone';
      /** E.g. «Новий рівень у SLOVO». */
      readonly title: string;
      /** The Level's number, the Badge's name, the Streak's length or the estimate. */
      readonly headline: string;
      /** The Level's name, or what the estimate is out of; undefined for a Badge or a Streak. */
      readonly detail: string | undefined;
    };

/** What a Share Card shows, built by the Core, the same in every format; the UI draws it. */
export interface ShareCardContent {
  /** What it shows, so a new one is measured afresh: the Entry's id, the Weekly Recap's week, or the progress it shows. */
  readonly shows: string;
  /**
   * Today's Word of the Day or a Word's Category, the Correction Type, the
   * chip of the Idiom Type, of a row or of a Tip, a Weekly Recap's week, or
   * the day of progress.
   */
  readonly overline: string | undefined;
  /** What VoiceOver reads of the card, without Stress marks. */
  readonly label: string;
  readonly body: ShareCardBody;
}

/** The texts a Share Card takes from the Edition; a Weekly Recap's spoken numbers are its Feed Notice's. */
export type ShareCardStrings = Pick<
  EditionStrings,
  | 'share'
  | 'feedNotices'
  | 'dates'
  | 'wordCard'
  | 'correctionCard'
  | 'idiomCard'
  | 'synonymRowCard'
  | 'tipCard'
  | 'vocabularySize'
>;

/**
 * The Share Card of an Entry, a Weekly Recap or progress, in the Edition's
 * texts. `locale` picks the plural forms of the
 * recap's numbers and of a Streak; `clock` says whether a Word's card is
 * today's Word of the Day.
 */
export function buildShareCardContent(
  subject: ShareCardSubject,
  strings: ShareCardStrings,
  locale: string,
  clock: Clock,
): ShareCardContent {
  if ('recap' in subject) {
    return weeklyRecapContent(subject.recap, subject.hideStreak, strings, locale);
  }
  if ('level' in subject) {
    const { level, name } = subject.level;
    return milestoneContent(`level:${String(level)}`, subject.date, strings, {
      title: strings.share.level.title,
      headline: fill(strings.share.level.headline, { level: String(level) }),
      detail: name,
    });
  }
  if ('badge' in subject) {
    const { id, name, date } = subject.badge;
    return milestoneContent(`badge:${id}`, date, strings, {
      title: strings.share.badge.title,
      headline: name,
      detail: undefined,
    });
  }
  if ('streak' in subject) {
    const { streak, date } = subject;
    return milestoneContent(`streak:${String(streak)}`, date, strings, {
      title: strings.share.streak.title,
      headline: pluralCount(locale)(strings.share.streak.headline, streak),
      detail: undefined,
    });
  }
  if ('vocabularySize' in subject) {
    const { estimate, total, date } = subject.vocabularySize;
    const texts = strings.share.vocabularySize;
    const title = texts.title;
    const headline = estimateText(estimate, strings);
    const detail = fill(texts.detail, { of: totalText(total, strings, locale) });
    return {
      ...milestoneContent(`vocabularySize:${String(estimate)}:${date}`, date, strings, {
        title,
        headline,
        detail,
      }),
      // The three lines are one sentence, so they are read as one.
      label: sentences([dayText(date, strings), `${title} ${headline} ${detail}`]),
    };
  }
  const { card } = subject;
  const model = card.model;
  const shows = card.entryId;
  switch (model.kind) {
    case 'word': {
      const overline =
        card.kind === 'word' && isTodaysWordOfTheDay(card, clock)
          ? strings.share.wordOfTheDay
          : model.categoryName;
      return {
        shows,
        overline,
        label: sentences([
          overline,
          stressLabel(strings.wordCard, model.lemma, model.stressedVowels),
          wordGrammarText(strings.wordCard, model, 'full'),
          // Last, as it ends with its own full stop.
          model.primaryDefinition,
        ]),
        body: {
          kind: 'word',
          lemma: model.lemma,
          grammar: wordGrammarText(strings.wordCard, model, 'short'),
          definition: model.primaryDefinition,
        },
      };
    }
    case 'idiom': {
      const overline = strings.idiomCard.idiomTypes[model.idiomType];
      const etymology = model.idiomType === 'placeName' ? model.etymology : undefined;
      return {
        shows,
        overline,
        label: sentences([
          overline,
          model.expression,
          model.primaryDefinition,
          etymology === undefined ? undefined : `${strings.idiomCard.etymology}: ${etymology}`,
        ]),
        body: {
          kind: 'idiom',
          expression: model.expression,
          definition: model.primaryDefinition,
          etymology,
        },
      };
    }
    case 'correction': {
      const overline = strings.correctionCard.correctionTypes[model.correctionType];
      return {
        shows,
        overline,
        label: sentences([
          overline,
          `${strings.share.nonStandard}: ${stressLabel(strings.wordCard, model.nonStandardForm, model.nonStandardStressedVowels)}`,
          `${strings.share.standard}: ${stressLabel(strings.wordCard, model.mainEquivalent, model.mainEquivalentStressedVowels)}`,
        ]),
        body: {
          kind: 'correction',
          nonStandardForm: model.nonStandardForm,
          standardForm: model.mainEquivalent,
        },
      };
    }
    case 'synonymRow': {
      const dominant = model.dominant.text;
      const members = `${model.members
        .slice(0, SHARED_MEMBERS)
        .map(({ text }) => text)
        .join(', ')}${model.members.length > SHARED_MEMBERS ? MORE_MEMBERS : ''}`;
      return {
        shows,
        overline: strings.synonymRowCard.chip,
        // The heading names the kind, as on the row's card, in place of the overline.
        label: sentences([
          fill(strings.synonymRowCard.heading, {
            dominant: withoutStress(dominant),
            members: withoutStress(members),
          }),
          model.meaning,
        ]),
        body: { kind: 'synonymRow', dominant, meaning: model.meaning, members },
      };
    }
    case 'tip':
      return {
        shows,
        overline: strings.tipCard.chip,
        // The heading names the kind, as on the Tip's card, in place of the overline.
        label: sentences([
          fill(strings.tipCard.heading, { title: withoutStress(model.title) }),
          model.nonStandardForm === undefined
            ? undefined
            : `${strings.share.nonStandard}: ${withoutStress(model.nonStandardForm)}`,
          `${strings.share.standard}: ${withoutStress(model.standardForm)}`,
        ]),
        body: {
          kind: 'tip',
          title: model.title,
          nonStandardForm: model.nonStandardForm,
          standardForm: model.standardForm,
        },
      };
  }
}

/**
 * A Weekly Recap's Share Card: the title, the week's dates as its
 * overline and the recap's numbers, with no words, without the Streak while
 * the reader hides it.
 */
function weeklyRecapContent(
  recap: WeeklyRecapModel,
  hideStreak: boolean,
  strings: ShareCardStrings,
  locale: string,
): ShareCardContent {
  const texts = strings.share.weeklyRecap;
  const labels = strings.feedNotices.weeklyRecap;
  const { spoken } = labels;
  const countOf = pluralCount(locale);
  const { firstDay, lastDay, seen, saved, known, streak, xp, goalDays } = recap;
  const monthOf = (day: LocalDate) => dateParts(strings.dates, day, 'full').month;
  const week =
    firstDay.month === lastDay.month
      ? fill(texts.week, {
          from: String(firstDay.day),
          to: String(lastDay.day),
          month: monthOf(lastDay),
        })
      : fill(texts.weekAcrossMonths, {
          from: String(firstDay.day),
          fromMonth: monthOf(firstDay),
          to: String(lastDay.day),
          toMonth: monthOf(lastDay),
        });
  const counted = (label: string, count: number, said: Plural) => ({
    said,
    count,
    shown: { label, count },
  });
  const numbers = [
    counted(labels.seen, seen, spoken.seen),
    counted(labels.saved, saved, spoken.saved),
    ...(known === undefined ? [] : [counted(labels.known, known, spoken.known)]),
    ...(hideStreak ? [] : [counted(labels.streak, streak, spoken.streak)]),
    ...(xp === undefined ? [] : [counted(labels.xp, xp, spoken.xp)]),
    ...(goalDays === undefined
      ? []
      : [
          {
            said: spoken.goalDays,
            count: goalDays,
            shown: { label: labels.goalDays, weekDays: goalDays },
          },
        ]),
  ];
  return {
    shows: week,
    overline: week,
    label: sentences([
      week,
      texts.title,
      ...numbers.map((number) => countOf(number.said, number.count)),
    ]),
    body: {
      kind: 'weeklyRecap',
      title: texts.title,
      numbers: numbers.map(({ shown }) => shown),
    },
  };
}

/** A local date, `YYYY-MM-DD`, as a progress Share Card's overline, e.g. «1 листопада». */
function dayText(date: string, strings: ShareCardStrings): string {
  return fill(strings.share.day, dateParts(strings.dates, parseLocalDate(date), 'full'));
}

/** The Share Card of a Level reached, a Badge earned or a Streak milestone, on its day. */
function milestoneContent(
  shows: string,
  date: string,
  strings: ShareCardStrings,
  texts: { title: string; headline: string; detail: string | undefined },
): ShareCardContent {
  const overline = dayText(date, strings);
  return {
    shows,
    overline,
    label: sentences([overline, texts.title, texts.headline, texts.detail]),
    body: { kind: 'milestone', ...texts },
  };
}
