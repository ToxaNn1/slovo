import { z } from 'zod';

import { TextSchema } from '../shared';
import { pluralOf, templateOf } from './shared';

/**
 * The Vocabulary Size Test «Скільки слів ти знаєш?»: its card on the tab
 * «Ігри», its lists and its result. Its Share Card's texts are under `share`.
 */
export const VocabularySizeStringsSchema = z.strictObject({
  /** Its card on the tab «Ігри». */
  card: z.strictObject({
    /** The card's title, the test's name, e.g. «Скільки слів ти знаєш?». */
    title: TextSchema,
    /** The line under the title before a first result, e.g. «Дві хвилини, і дізнаєшся.». */
    line: TextSchema,
    /** The button that starts the first test. */
    start: TextSchema,
    /** The last result, under the title. Takes `{estimate}`, the estimate as the result shows it. */
    last: templateOf('estimate'),
    /** The smaller button after a result, which takes the test again. */
    again: TextSchema,
  }),
  /** What VoiceOver reads for the ✕ that leaves the test. */
  close: TextSchema,
  /** Where the test is, e.g. «Список 2 з 4». Takes `{n}` and `{total}`. */
  progress: templateOf('n', 'total'),
  /** The heading over each list. */
  title: TextSchema,
  /** The line under the heading. */
  hint: TextSchema,
  /** The button under each list, which goes on to the next list or the result. */
  next: TextSchema,
  /** What VoiceOver announces when the next list comes up. Takes `{n}` and `{total}`. */
  announcement: templateOf('n', 'total'),
  /** The digits' group separator of the numbers the test shows, e.g. a no-break space in «7 000». */
  digitGroup: TextSchema,
  /** The result. */
  result: z.strictObject({
    /** Over the big number, e.g. «Ти знаєш близько». */
    lead: TextSchema,
    /** Under it, from 1 000 Words up, e.g. «із 18 тисяч слів SLOVO». `{count}` is the thousands. */
    ofThousands: pluralOf(),
    /** Under it, under 1 000 Words, e.g. «із 545 слів SLOVO». */
    ofWords: pluralOf(),
    /** A higher estimate than the last one. Takes `{change}`, e.g. «1 000», and `{date}`, its day, e.g. «25 листопада». */
    up: templateOf('change', 'date'),
    /** The same estimate as the last one. Takes `{date}`. */
    same: templateOf('date'),
    /** A lower estimate than the last one, in kind words. Takes `{change}` and `{date}`. */
    down: templateOf('change', 'date'),
    /** The Rarity Range the test set. Takes `{range}`, in the words of `settings.rarity`, e.g. «від 1 до 3». */
    rarity: templateOf('range'),
    /** The button that opens its Share Card. */
    share: TextSchema,
    /** The button that closes the test. */
    done: TextSchema,
  }),
  /** The end when nothing can be told from the taps, e.g. every made-up word tapped. */
  unclear: z.strictObject({
    /** The heading, e.g. «Цього разу не вдалося порахувати». */
    title: TextSchema,
    /** What to do the next time. */
    line: TextSchema,
    /** The button that takes the test again at once. */
    again: TextSchema,
  }),
  /** The toast when the result can't be kept; the last list stays, to go on from again. */
  saveFailed: TextSchema,
});
