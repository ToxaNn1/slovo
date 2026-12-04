import type { ColorTokens, EditionTokens, MascotState, TextSize } from '@slovo/contracts';

import { fontScaleCap, role, withTextSize, type TypeRoleSpec } from './type-role';

/**
 * The design tokens from `docs/design/README.md`. The Core names every
 * token and holds the neutral values; an Edition supplies its own values in
 * `editions/<edition>/tokens.json` (ADR 0006). Sizes and spacing belong to the
 * layouts, so they stay in the Core.
 *
 * This file holds the shared base: the Theme's colours, the type roles, the
 * shadows, wedges and halftone, motion and the Mascot, the spacing grid and the
 * measures every screen shares.
 */

/** Light or dark: how the app is drawn right now. */
export type ColorScheme = 'light' | 'dark';

export interface DesignTokens {
  readonly colors: Readonly<Record<ColorScheme, ColorTokens>>;
  /** Font family names, or `undefined` for the platform's system font. */
  readonly fontFamilies: { readonly word: string | undefined; readonly ui: string | undefined };
  readonly radii: {
    readonly tile: number;
    readonly card: number;
    readonly chip: number;
    readonly button: number;
    readonly sheet: number;
  };
}

/**
 * The Core's neutral tokens, used for every group an Edition leaves out: greys
 * alone. A right answer and the heart take the accent, a wrong answer the ink,
 * and a destructive action a grey that carries white text in both Themes.
 */
export const coreTokens: DesignTokens = {
  colors: {
    light: {
      background: '#F4F4F2',
      surface: '#FFFFFF',
      ink: '#161616',
      muted: '#6A6A6A',
      tagline: '#6A6A6A',
      accent: '#161616',
      accentText: '#161616',
      decor: '#D6D6D2',
      surfaceSunken: '#EFEFEC',
      line: 'rgba(0, 0, 0, 0.1)',
      correct: '#161616',
      wrong: '#161616',
      heart: '#161616',
      destructive: '#6A6A6A',
      tile: '#FFFFFF',
      tileEdge: '#D6D6D2',
      accentEdge: '#000000',
      onAccent: '#FFFFFF',
      highlight: '#E8E8E5',
      silhouette: 'rgba(0, 0, 0, 0.14)',
      tabBar: 'rgba(244, 244, 242, 0.94)',
    },
    dark: {
      background: '#111111',
      surface: '#1C1C1C',
      ink: '#F2F2F0',
      muted: '#9C9C9C',
      tagline: '#9C9C9C',
      accent: '#F2F2F0',
      accentText: '#F2F2F0',
      decor: '#3A3A3A',
      surfaceSunken: '#262626',
      line: 'rgba(255, 255, 255, 0.12)',
      correct: '#F2F2F0',
      wrong: '#F2F2F0',
      heart: '#F2F2F0',
      destructive: '#6A6A6A',
      tile: '#262626',
      tileEdge: '#000000',
      accentEdge: '#9C9C9C',
      onAccent: '#111111',
      highlight: '#3A3A3A',
      silhouette: 'rgba(255, 255, 255, 0.1)',
      tabBar: 'rgba(17, 17, 17, 0.94)',
    },
  },
  fontFamilies: { word: undefined, ui: undefined },
  radii: { tile: 14, card: 22, chip: 11, button: 14, sheet: 22 },
};

/** The Edition's tokens over the Core's neutral ones, group by group. */
export function designTokens(edition: EditionTokens): DesignTokens {
  return {
    colors: edition.colors ?? coreTokens.colors,
    fontFamilies: edition.fontFamilies ?? coreTokens.fontFamilies,
    radii: edition.radii ?? coreTokens.radii,
  };
}

/**
 * The Core's type roles: a role carries its weight, so components
 * write none. The word family sets the loud roles, the UI family the reading
 * text and the meta.
 */
export const typeRoles = {
  shout: withTextSize('number', role('word', '900', 96, 88, -5)),
  heroWord: withTextSize('still', role('word', '900', 44, 46, -1.3)),
  /** `heroWord` whose text grows up to the text cap with the phone's text size. */
  panelHeroWord: role('word', '900', 44, 46, -1.3),
  screenTitle: withTextSize('number', role('word', '900', 26, 26, -1, 'uppercase')),
  heading: role('word', '800', 19, 21.1, 0.5),
  eyebrow: role('word', '700', 12, 14.2, 2, 'uppercase'),
  /** `eyebrow` whose text grows up to the number cap with the phone's text size. */
  wordOfTheDayEyebrow: withTextSize('number', role('word', '700', 12, 14.2, 2, 'uppercase')),
  buttonLabel: withTextSize('number', role('word', '900', 15, 15, 0, 'uppercase')),
  listWord: withTextSize('number', role('word', '800', 19, 22.4)),
  /** Reading text: a Definition. */
  definition: role('ui', '500', 19, 27),
  /** Reading text: an Example. */
  example: role('ui', '400', 19, 27.9),
  /** Reading text: the line under a heading. */
  sub: role('ui', '500', 15, 21),
  /** `sub` whose text grows not at all with the phone's text size. */
  widgetSub: withTextSize('still', role('ui', '500', 15, 21)),
  /** `sub` whose text grows up to the number cap with the phone's text size. */
  widgetGuideSub: withTextSize('number', role('ui', '500', 15, 21)),
  /** `sub` whose text grows up to the number cap with the phone's text size. */
  dialogSub: withTextSize('number', role('ui', '500', 15, 21)),
  meta: role('ui', '500', 15, 19.6),
  /** `meta` whose text grows up to the number cap with the phone's text size. */
  onboardingMeta: withTextSize('number', role('ui', '500', 15, 19.6)),
  /** A Settings row's label. */
  rowLabel: role('ui', '600', 15, 17.8),
  /** The muted line under a Settings row's label, and its value. */
  rowSub: role('ui', '400', 15, 19.6),
  /** The Narrator Voice screen's sample Word, syllable by syllable. */
  voiceSample: withTextSize('still', role('word', '900', 44, 44, -1.5)),
  /** The caption under the sample Word: its syllables and part of speech. */
  voiceCaption: role('ui', '600', 15, 15),
  /** A Narrator Voice's name on its tile. */
  voiceName: role('word', '900', 15, 15),
  /** What a Narrator Voice sounds like, under its name. */
  voiceDescription: role('ui', '500', 12, 12),
  /** The «ЧИТАЄ · …» and «ОБЕРИ ГОЛОС» labels of the voice screen. */
  voiceLabel: role('word', '700', 12, 12, 1.5, 'uppercase'),
  /** The «РІДКІСТЬ» heading of the Rarity Range picker in Settings. */
  rangeTitle: role('word', '900', 15, 18, 0.5, 'uppercase'),
  /** The range the Rarity Range picker holds, «від 2 до 4». */
  rangeValue: role('ui', '700', 15, 18),
  /** The number on a bar of the Rarity Range picker. */
  rangeNumber: role('word', '900', 19, 19),
  /** A tab's label under its icon. */
  tabLabel: withTextSize('number', role('ui', '600', 12, 12)),
  /** The rotated black title of a bottom sheet. */
  sheetTitle: withTextSize('number', role('word', '900', 19, 23, 0.5, 'uppercase')),
  /** The title of a row of the gestures hint sheet, «Вправо — знаю». */
  hintRowTitle: role('word', '900', 15, 17),
  /** A toast's message. */
  toast: withTextSize('number', role('ui', '600', 15, 20.4)),
  /** `toast` whose text grows up to the text cap with the phone's text size. */
  pronunciationToast: role('ui', '600', 15, 20.4),
  /** The label of a toast's button. */
  toastAction: withTextSize('number', role('word', '800', 12, 12, 0, 'uppercase')),
  /** The mark's label in the wedge at the edge a swiped Entry card leaves (board 04). */
  swipeEdge: role('word', '900', 26, 26, -0.5, 'uppercase'),
  /** The stamp a swipe leaves on a marked Entry card. */
  swipeStamp: role('word', '800', 19, 23.2, 2, 'uppercase'),
  /** The app's name beside the wedge at the top of the Feed. */
  logo: withTextSize('number', role('word', '900', 19, 19, -0.5)),
  /** Today in the Feed's header. */
  headerDate: withTextSize('number', role('ui', '600', 15, 15)),
  /** The Streak in its pill. */
  streak: withTextSize('number', role('word', '800', 15, 15)),
  /** The word an onboarding step shouts on its red top. */
  stepShout: withTextSize('fixed', role('word', '900', 168, 151, -8)),
  /** An onboarding step's title. */
  stepTitle: withTextSize('number', role('word', '800', 26, 28.8, -0.5)),
  /** An onboarding step's text under its title. */
  stepText: role('ui', '400', 15, 21.6),
  /** The number on a Daily Goal tile of the onboarding. */
  goalNumber: withTextSize('number', role('word', '900', 26, 26)),
  /** The unit under a Daily Goal tile's number. */
  goalUnit: role('ui', '600', 12, 12),
  /** The title of a Feed Notice's card. */
  noticeTitle: role('word', '900', 19, 20.7),
  /** The text of a Feed Notice's card, under its title. */
  noticeText: role('ui', '400', 15, 22),
  /** A number of the Weekly Recap. */
  recapNumber: role('word', '900', 20, 20),
  /** The label under a number of the Weekly Recap. */
  recapLabel: role('ui', '500', 12, 14),
  /** The week's dates beside the Weekly Recap's title, «26.10–1.11». */
  recapDates: role('ui', '500', 15, 15),
  /** The Weekly Recap's «Готово». */
  recapDone: withTextSize('number', role('word', '900', 13, 13, 0, 'uppercase')),
  /** The title of Yesterday's quiz, «Памʼятаєш учорашнє слово?» (board f5). */
  yesterdayTitle: role('word', '900', 19, 22),
  /** The red Lemma of Yesterday's quiz (board f5). */
  yesterdayLemma: withTextSize('number', role('word', '800', 26, 26)),
  /** A meaning on its option of Yesterday's quiz (board f5). */
  yesterdayOption: role('ui', '600', 15, 19),
  /** «Влучно!» or «Майже. Наступне вийде.» under the options of Yesterday's quiz (board f5). */
  yesterdayVerdict: role('word', '800', 15, 15),
  /** The Due Quiz card's big count behind its text (board 09, screen 73). */
  dueQuizCount: withTextSize('number', role('word', '900', 140, 140)),
  /** The Due Quiz card's title, «Перевір себе» (board 09). */
  dueQuizTitle: role('word', '900', 19, 20.9),
  /** The Due Quiz card's line, «2 слова на сьогодні» (board 09). */
  dueQuizLine: role('ui', '600', 15, 15),
  /** The Due Quiz sheet's place, «1 з 2» (board 09). */
  dueQuizProgress: role('word', '700', 12, 12, 1.5, 'uppercase'),
  /** The Lemma on the Due Quiz sheet (board 09). */
  dueQuizLemma: withTextSize('number', role('word', '900', 26, 26, -0.5)),
  /** «Що це означає?» on the Due Quiz sheet (board 09). */
  dueQuizQuestion: role('ui', '500', 15, 19.5),
  /** The mark of a meaning on the Due Quiz sheet, «А», «Б», «В» (board 09). */
  dueQuizMark: role('word', '900', 15, 15),
  /** The Word of the Community Word card. */
  communityWord: withTextSize('number', role('word', '900', 26, 26, -0.5)),
  /** The Definition under the Word of the Community Word card. */
  communityDefinition: role('ui', '500', 15, 20.6),
  /** The title of the end-of-Cycle card. */
  endOfCycleTitle: withTextSize('number', role('word', '900', 26, 29)),
  /** «Денна ціль» over the goal-reached card. */
  goalReachedLabel: role('word', '800', 12, 12, 2),
  /** The slanted plate of the goal-reached card, «3 / 3 слова». */
  goalReachedPlate: role('word', '800', 12, 12, 1),
  /** «Ціль дня виконано!». */
  goalReachedTitle: withTextSize('number', role('word', '900', 44, 42, -1.8, 'uppercase')),
  /** The line under the goal-reached card's title. */
  goalReachedText: role('ui', '600', 19, 25.7),
  /** «Сьогодні ви зібрали» and the label under the Streak on the goal-reached card. */
  goalReachedCaption: role('word', '800', 12, 14.2, 1.5),
  /** A Word Seen today on its plate of the goal-reached card. */
  goalReachedWord: role('word', '900', 19, 19, -0.4),
  /** The Streak's number on the goal-reached card. */
  goalReachedStreak: withTextSize('number', role('word', '900', 44, 44)),
  /** The goal-reached card's button. */
  goalReachedButton: role('word', '900', 15, 15),
  /** The Games screen's title. */
  gamesTitle: role('word', '900', 44, 44, -1, 'uppercase'),
  /** The title of a group of Game Modes, after its red mark. */
  groupTitle: role('word', '800', 12, 12, 1.5, 'uppercase'),
  /** The glyph on a Game Mode's tile. */
  modeGlyph: role('word', '900', 15, 15),
  /** A Game Mode's name in its row. */
  modeName: role('ui', '700', 15, 16.9),
  /** A Game Mode's line under its name. */
  modeLine: role('ui', '400', 15, 18.5),
  /** A Game Mode's Best result at the end of its row. */
  modeBest: role('word', '800', 12, 12),
  /** A group's title in its band of the Games hub, «Значення». */
  hubGroupTitle: role('ui', '800', 21, 23.1),
  /** A slanted tag of the Games hub, «нове» or «Щодня нове». */
  hubTag: withTextSize('number', role('ui', '700', 12, 12)),
  /** The glyph in a Game Mode's node on the hub's timeline. */
  hubNodeGlyph: withTextSize('fixed', role('word', '900', 19, 23.8)),
  /** A Game Mode's name in its row of the hub. */
  hubModeName: role('ui', '700', 17, 20.4),
  /** A Game Mode's line under its name, in its row or on its red card. */
  hubModeLine: role('ui', '400', 14, 18.9),
  /** «Рекорд: 12 з 15» or «Ще розминається» under a mode's line. */
  hubModeNote: role('ui', '700', 13, 16.9),
  /** The chosen Game Mode's name on its red card. */
  hubCardName: role('word', '900', 20, 25),
  /** The chosen mode's line on its red card. */
  hubCardLine: role('ui', '500', 14, 18.9),
  /** `hubCardLine` whose text grows up to the number cap with the phone's text size. */
  crosswordDayLine: withTextSize('number', role('ui', '500', 14, 18.9)),
  /** «ГРАТИ» and «РОЗГАДАТИ» on the hub. */
  hubButton: withTextSize('number', role('word', '800', 14, 14, 0, 'uppercase')),
  /** «Кросворд дня» on its card of the hub. */
  crosswordHubTitle: withTextSize('number', role('word', '900', 26, 32.5)),
  /** The Daily Crossword's name on its red card. */
  crosswordTitle: role('word', '900', 19, 20, 0, 'uppercase'),
  /** The Daily Crossword's name in its screen's header, beside the back tile. */
  crosswordHeader: withTextSize('number', role('word', '900', 19, 19, 0, 'uppercase')),
  /** A screen's own action at the far end of its header, as the Daily Crossword's «Підказка». */
  headerAction: withTextSize('number', role('ui', '700', 15, 15)),
  /** How far today's Daily Crossword has come, on its red card. */
  crosswordState: role('word', '800', 12, 12, 1, 'uppercase'),
  /** The day under the Daily Crossword's name on its red card. */
  crosswordDay: role('ui', '600', 15, 19.6),
  /** The crossing Daily Crossword's name and day on its card of the hub. */
  crosswordCardTitle: withTextSize('number', role('word', '800', 15, 16.9)),
  /** The line under it, its grid size and count of Words, and the solved card's time line. */
  crosswordCardLine: withTextSize('number', role('ui', '500', 15, 19.6)),
  /** The solved card's red mark, «✓ Розвʼязано». */
  crosswordCardMark: withTextSize('number', role('word', '900', 19, 21.1)),
  /** A letter in a cell of the small grid on the Daily Crossword's red card. */
  crosswordMiniLetter: role('word', '800', 12, 14.2, 0, 'uppercase'),
  /** The XP earned in all, in its pill beside the Games screen's title. */
  xpPill: withTextSize('number', role('word', '800', 15, 15)),
  /** «Життів: 4 з 5» in its red label under the Round's header (board 07). */
  roundLives: role('ui', '600', 15, 15),
  /** The label over a Round's prompt, and a Quick Question's title. */
  roundLabel: role('word', '800', 12, 12, 1.5, 'uppercase'),
  /** A Round's head: its label and place, such as «НАГОЛОС · 6/10». */
  roundHead: role('word', '800', 12, 12, 2, 'uppercase'),
  /** A restyled Round's ask on its card (board 07 g3, g4), such as «Як сказати краще?» or the Word in «Звідки слово». */
  roundAsk: role('word', '900', 32, 40),
  /** The form a «Впиши слово» Round asks to replace, under its ask (board 07 g3): «замість «вірогідно»». */
  roundInstead: role('ui', '500', 15, 20.6),
  /** The Word of a «Звідки слово» Round whole on its full-width tile (board g4). */
  roundOriginWord: role('word', '900', 26, 26, -1),
  /** The Game Mode and the Round over the question on the ground (board «slogo game last»), such as «НАГОЛОС · 1/10». */
  roundKicker: role('word', '800', 12, 12, 2, 'uppercase'),
  /** A letter of the Word on its cell in «Наголос» on the ground (board «slogo game last»), a vowel's tile or a muted consonant. */
  vowelCell: withTextSize('number', role('word', '900', 26, 32.5, 0, 'uppercase')),
  /** The hint under the vowel buttons of «Наголос» (board 06): «Торкнись голосної, на яку падає наголос». */
  roundHint: role('ui', '500', 15, 21),
  /** A Quick Question's label on its ink tag (board f3), such as «ПОРАДА». */
  quickQuestionTag: role('word', '800', 12, 12, 1, 'uppercase'),
  /** A Quick Question's prompt on its card (board f3), such as «Як правильно?». */
  quickQuestionPrompt: role('word', '900', 26, 28.6),
  /** The non-standard form a Quick Question's Tip replaces, under its prompt (board f3): «замість «скіко»». */
  quickQuestionInstead: role('ui', '500', 15, 21),
  /** A Quick Question's option on its tile when it is a Word (board f3). */
  quickQuestionOptionWord: role('word', '800', 15, 18.8),
  /** A Round's option on its tile when it is a Word. */
  roundOptionWord: role('word', '800', 19, 23.2),
  /** A Round's option on its tile when it is a sentence. */
  roundOptionSentence: role('ui', '600', 19, 24.6),
  /** A Round's option on its tile when it is a long text. */
  roundOptionLong: role('ui', '500', 19, 26.1),
  /** The key of a Round's option, such as «А»: a line of 20 centres the letter in its box. */
  roundOptionKey: role('word', '900', 15, 18.8),
  /** The verdict over the Round's answer sheet, right or wrong: the board's big uppercase banner title. */
  roundVerdict: role('word', '900', 26, 26, -0.5, 'uppercase'),
  /**
   * The answer card's verdict, such as «Майже. Наступне вийде.»: the banner title's
   * type, with lines far enough apart that a wrapped line's capital marks,
   * Й's breve and Ї's dots, clear the line over it.
   */
  answerVerdict: role('word', '900', 26, 32.9, -0.5, 'uppercase'),
  /** A Round's explanation, and the Definition under its prompt. */
  roundExplanation: role('ui', '400', 19, 29.6),
  /** A round's question when it is a text, such as a Definition to guess the Word by. */
  roundPrompt: role('ui', '500', 26, 34),
  /** A letter in a blank of the typed answer. */
  blankLetter: role('word', '900', 19, 22.5),
  /** What the user types as a Round's answer. */
  typedAnswer: role('word', '800', 19, 22.8),
  /** The number of a step of the widget guide. */
  guideNumber: withTextSize('still', role('ui', '700', 15, 15)),
  /** The title of a step of the widget guide. */
  guideTitle: withTextSize('number', role('ui', '700', 19, 22.4)),
  /** The mode over the Lemma on a widget of the widget guide's drawing (board 15: 8 and 9). */
  widgetMode: withTextSize('still', role('word', '800', 8, 10, 1.2, 'uppercase')),
  /** The Lemma on the drawing's small widget (board 15: 19 at 158 wide). */
  widgetSmallLemma: withTextSize('still', role('word', '500', 19, 23)),
  /** The Lemma on the drawing's medium widget (board 15: 26 at 346 wide, 24 at the drawing's width). */
  widgetLemma: withTextSize('still', role('word', '500', 24, 29)),
  /** The short line under the Lemma on the drawing's medium widget. */
  widgetLine: withTextSize('still', role('word', '500', 12, 15)),
  /** An Idiom's «Походження», the tab «Звідки» (XEntry2 e7). */
  idiomEtymology: role('ui', '500', 19, 28.5),
  /** An Idiom's expression, from 26 on `titleScale` (XEntry2 e7: line 1.02, tracking −1 at 40). */
  idiomExpression: withTextSize('still', role('word', '900', 26, 27.2, -0.8)),
  /** An Idiom's primary Definition in the tab «Суть», at the user's font size (XEntry2 e7). */
  idiomEssence: role('ui', '500', 19, 26.8),
  /** A Synonym Row's dominant, on one line at the Lemma's size (XEntry2 e8: line 1). */
  synonymDominant: withTextSize('still', role('word', '900', 44, 46, -1.3)),
  /** A Synonym Row's member, one per row, at the user's font size (XEntry2 e8). */
  synonymMember: role('word', '800', 19, 20.9),
  /** The name of a row on the Hidden screen. */
  hiddenName: withTextSize('number', role('ui', '700', 15, 18)),
  /** The kind label under a name on the Hidden screen: «запис», «категорія», «тип карток». */
  hiddenKind: role('ui', '500', 12, 12),
  /** The count beside a Collection's title. */
  collectionCount: role('word', '500', 19, 19),
  /** A recent query of Search. */
  recentQuery: role('ui', '600', 15, 17.8),
  /** The text button that clears the recent queries of Search, smaller than the label beside it (board 09). */
  recentClear: role('ui', '600', 15, 18.2),
  /** What the reader types in the Search field (board 09, screen 78). */
  searchText: role('ui', '600', 15, 18.8),
  /** «Скасувати» beside the Search field, which closes Search (board 09, screen 78). */
  searchCancel: role('ui', '600', 15, 18),
  /** The text button that clears the history of the Saved screen, smaller than a title (board 09). */
  historyClear: role('ui', '600', 15, 18.2),
  /** The line on a solved Daily Crossword. */
  crosswordSolved: role('word', '500', 26, 29.7),
  /** A segment's label in a segmented control. */
  segment: withTextSize('number', role('ui', '700', 15, 18.5)),
  /**
   * The part of speech beside the Lemma on a Word card. A line of the font's own height keeps the
   * letters in the middle of the line on iOS, level with the register chip beside them (owner 16.11).
   */
  partOfSpeech: role('ui', '600', 15, 18),
  /** `partOfSpeech` whose text grows up to the number cap with the phone's text size. */
  cardPartOfSpeech: withTextSize('number', role('ui', '600', 15, 18)),
  /** A Word named as a link inside a line of reading text, such as a Synonym Row's dominant. */
  linkWord: role('word', '800', 15, 21),
  /** An accent text button's label, such as «Детальніше» under a long tab. */
  textLink: role('ui', '700', 15, 15),
  /** The text under a section heading of a card: the Word History, the etymology. */
  sectionText: role('ui', '400', 15, 22),
  /** A non-standard form a Word card links to a Correction, in italics. */
  oftenSaidForm: role('word', '400', 15, 19.3),
  /** A Collection's name on its card of the Collections screen. */
  collectionCardName: role('word', '800', 15, 18.2),
  /** A Collection's name over its rows, and its count of Words under it (board 09). */
  collectionTitle: withTextSize('number', role('word', '900', 26, 26, -1)),
  collectionWordCount: role('ui', '500', 15, 18.2),
  /** How many Entries a Collection holds, under its name on its card. */
  collectionCardCount: role('ui', '600', 12, 12),
  /** The line under the plate of a Collection's delete sheet (board 09). */
  collectionSheetMessage: role('ui', '500', 15, 21.6),
  /** The muted line of a Collection's share sheet (board 09). */
  collectionSheetNote: role('ui', '500', 15, 22),
  /** The Collection Link in its box on the share sheet (board 09). */
  collectionLink: role('ui', '600', 15, 15),
  /** A Synonym Row member's shade note, upright at the right end of its row (XEntry2 e8). */
  shadeNote: role('ui', '500', 15, 19.5),
  /** `Lemma, hero`: the onboarding welcome's Lemma. */
  heroLemma: withTextSize('number', role('word', '900', 76, 76)),
  /** The Rarity Range's big number behind the Rarity Test's result (board 11, screen 93). */
  rarityTestNumber: withTextSize('number', role('word', '900', 200, 200)),
  /** The line over the Rarity Test's result, «Твоя рідкість — до {n}…» (XSettings t7). */
  rarityTestResult: withTextSize('number', role('word', '900', 30, 31.5)),
  /** The note under the Rarity Test result's bars, «{known} з {total} слів знайомі…». */
  rarityTestNote: role('ui', '400', 17, 22),
  /** A quiet text button of the onboarding, such as «Пропустити» and «Пізніше». */
  quietAction: withTextSize('number', role('ui', '700', 15, 18.2)),
  /** A Word on its cell of the Pairs Game. */
  pairsWord: role('word', '800', 15, 17.1),
  /** A Definition on its cell of the Pairs Game, wrapping over as many lines as it needs. */
  pairsDefinition: role('ui', '600', 15, 19),
  /** An empty state's title. */
  emptyTitle: withTextSize('number', role('word', '900', 19, 21.6)),
  /** An empty state's line of muted text under its title. */
  emptyText: role('ui', '400', 15, 22),
  /** A reminder's time on its Settings row. */
  reminderTime: role('word', '500', 19, 22.5),
  /** The «soon» tag of a Settings row that a later version brings. */
  soonTag: withTextSize('number', role('ui', '700', 12, 14.2, 1.5, 'uppercase')),
  /** A letter on its cell of the Daily Crossword. */
  crosswordLetter: withTextSize('number', role('word', '900', 26, 31.2, 0, 'uppercase')),
  /** The clue of the Daily Crossword's selected word, on its bar. */
  crosswordClue: withTextSize('clue', role('ui', '600', 15, 19.5)),
  /** The selected word's number and direction, such as «1→», on its red badge of the clue bar. */
  crosswordClueNumber: role('word', '900', 15, 15),
  /** A letter on a path chip over the Daily Crossword's Letter Wheel: uppercase, as the tiles. */
  crosswordPathLetter: withTextSize('number', role('word', '900', 15, 15, 0, 'uppercase')),
  /** A word's number in the corner of its first cell of the Daily Crossword. */
  crosswordCellNumber: withTextSize('number', role('ui', '700', 12, 12)),
  /** A letter on a key of the Daily Crossword's keyboard. */
  crosswordKey: role('ui', '700', 15, 18, 0, 'uppercase'),
  /** A letter of the wordmark popping up on the splash, on its 390-wide frame; the splash scales it. */
  splashLetter: withTextSize('fixed', role('word', '900', 58, 58, -2)),
  /** The tagline under the splash's wordmark, on its 390-wide frame; the splash scales it. */
  splashTagline: withTextSize('fixed', role('ui', '500', 19, 19)),
  /** The Category's name on its filled chip of a Word card. */
  categoryChip: withTextSize('number', role('ui', '600', 12, 14.4)),
  /** The name of an unselected tab in an Entry card's tab bar (board XEntry2). */
  cardTab: withTextSize('number', role('ui', '600', 15, 15)),
  /**
   * The name of the selected tab in an Entry card's tab bar. The board sets
   * it in Onest 800, which the Edition does not ship (400 to 700), so it takes
   * the heaviest Onest there is.
   */
  cardTabSelected: withTextSize('number', role('ui', '700', 15, 15)),
  /** A chip's label: a Category of the Mix, a tab of the Saved screen. */
  chipLabel: withTextSize('number', role('ui', '700', 15, 18.2)),
  /** The count beside a chip's label. */
  chipCount: withTextSize('number', role('ui', '600', 12, 14)),
  /** The seconds left beside a timed Game's bar. */
  timerSeconds: role('word', '800', 15, 18.2),
  /** The giant ∞ behind the end-of-Cycle card. */
  endOfCycleInfinity: withTextSize('fixed', role('word', '900', 330, 330)),
  /** A Badge's symbol on its mark, at a 156-wide mark; the mark scales it to a third of its side. */
  badgeSymbol: role('word', '900', 52, 62),
  /** The «НОВА» tag on an earned Badge the reader has not opened. */
  badgeNewTag: withTextSize('fixed', role('word', '900', 12, 12, 1, 'uppercase')),
  /** The Game Review's title. */
  reviewTitle: role('word', '800', 15, 15),
  /** The ✓ or ✗ on a Round's mark in the Game Review. */
  reviewMark: role('word', '900', 15, 15),
  /** A Round's Lemma in the Game Review. */
  reviewWord: role('ui', '700', 15, 17),
  /** The big Streak at the top of the stats sheet. */
  statsStreak: role('word', '900', 64, 64),
  /** The words beside the big Streak of the stats sheet. */
  statsStreakLabel: withTextSize('number', role('word', '900', 19, 20.9)),
  /** A count's number on the stats sheet's grid. */
  statsCount: role('word', '900', 26, 26),
  /** The «ЗНАЮ» over the stats sheet's Known counts. */
  statsKicker: role('word', '800', 15, 15, 1.5),
  /** A Known count of the stats sheet, over the name of its kind of Entry. */
  statsKnownCount: role('word', '900', 26, 26),
  /** The words under a count of the stats sheet, on its card. */
  statsCountLabel: role('ui', '500', 15, 18.5),
  /** The words under a count of the stats sheet, and the Best Streak. */
  statsNote: role('ui', '400', 15, 19.3),
  /** A line of the stats sheet's Known and due counts. */
  statsLine: role('ui', '700', 19, 26.8),
  /** The title of the Feed's error state. */
  errorTitle: withTextSize('number', role('word', '900', 26, 28.6)),
  /** What went wrong, under the title of the Feed's error state. */
  errorText: role('ui', '400', 15, 21.8),
  /** A Tip's title, from 26 on `titleScale` (board XEntry2 e9: line 1.1). */
  tipTitle: withTextSize('still', role('word', '900', 26, 27.2, -0.8)),
  /** A Tip's rule on its card's «Правило» tab (board XEntry2 e9). */
  tipRule: role('ui', '500', 19, 26.6),
  /** The trailing text of a list row, such as when it was saved. */
  rowTrailing: withTextSize('number', role('ui', '700', 12, 12)),
  /** The title on the red panel of the Game's result. */
  resultTitle: role('word', '900', 44, 41.8, -1.5),
  /** `resultTitle` whose text grows up to the number cap with the phone's text size. */
  posterResultTitle: withTextSize('number', role('word', '900', 44, 41.8, -1.5)),
  /** The line under the title of the Game's result. */
  resultLine: role('ui', '700', 15, 18.8),
  /** The capitalised label over a group of controls or a card's section. */
  sectionLabel: role('word', '800', 12, 12, 1, 'uppercase'),
  /** How far a run of questions has come, such as «4 з 10» of the Rarity Test. */
  progressCount: withTextSize('number', role('ui', '600', 15, 15)),
  /** `progressCount` whose text grows up to the text cap with the phone's text size. */
  rarityTestCount: role('ui', '600', 15, 15),
  /** The name of a setting tile on «Мої Теми», «РІДКІСТЬ». */
  mixSettingLabel: withTextSize('number', role('word', '800', 12, 12, 1.2)),
  /** The value of a setting tile on «Мої Теми», «1–5» or «3/4». */
  mixSettingValue: withTextSize('number', role('word', '900', 19, 19, -0.5)),
  /** A group's heading on «Мої Теми», «Світ навколо». */
  mixGroupName: withTextSize('number', role('word', '900', 19, 21, -0.4)),
  /** A Category's name under its cover in a two-column group. */
  mixCoverName: withTextSize('number', role('word', '800', 15, 17.3)),
  /** A Category's name under its cover in a three-column group. */
  mixCoverNameSmall: withTextSize('number', role('ui', '700', 12, 14.4)),
  /** A Badge's date or progress under its mark on the Badges screen. */
  badgeProgress: role('ui', '500', 12, 14.2),
  /** A Badge's name under its title on the stamp of a newly earned Badge. */
  stampName: role('ui', '500', 15, 19.7),
  /** The ink ribbon of a Badge's stamp, «ТЕПЕР ТВОЯ». */
  stampRibbon: role('word', '900', 12, 12, 1, 'uppercase'),
  /** The name of a Badge on its toast, as written. */
  badgeToastName: role('word', '900', 15, 16.2),
  /** The line of a Badge's toast. */
  badgeToastLine: role('ui', '500', 15, 19.6),
  /** A Badge family's name over its cards on the Badges screen. */
  badgeScreenFamily: withTextSize('number', role('word', '900', 19, 19)),
  /** A Badge's name on its card of the Badges screen. */
  badgeCardName: withTextSize('number', role('word', '800', 15, 18.5)),
  /** A Badge's condition on its card of the Badges screen. */
  badgeCardCondition: withTextSize('number', role('ui', '500', 12, 16)),
  /** A Badge's status on its card, «Отримано» or «Ще ні · 77%». */
  badgeCardStatus: withTextSize('number', role('ui', '600', 12, 14)),
  /** A Badge family's name on its card of the families overview. */
  badgeFamilyName: withTextSize('number', role('word', '900', 19, 21.1)),
  /** A Badge family's description on its card of the families overview. */
  badgeFamilyText: role('ui', '500', 15, 21.4),
  /** The «ФОРМА» label before a Badge family's shape in the families overview. */
  badgeFamilyLabel: withTextSize('number', role('word', '700', 12, 12, 1.5)),
  /** A Badge's name under its mark in the Badge sheet (`XSaved` p3/p4). */
  badgeSheetName: withTextSize('number', role('word', '900', 26, 28.6)),
  /** The name and the count over a Badge family's row of marks on the Profile (`SlovoApp` profile). */
  badgeFamily: withTextSize('number', role('ui', '600', 12, 12)),
  /** The first letter of the reader's name in the Profile header's avatar. */
  profileAvatarLetter: withTextSize('fixed', role('word', '900', 26, 26)),
  /** The reader's name, or the invitation to add one, in the Profile header. */
  profileName: role('word', '800', 19, 23.2),
  /** «Рівень N — назва» under the name in the Profile header. */
  profileHeaderLevel: role('ui', '500', 15, 18.5),
  /** A line of the Profile with no card of its own, such as all XP while the Levels are off. */
  profileText: role('ui', '400', 15, 22),
  /** The turned cream word in the corner of the new Level screen, «РІВЕНЬ» (board 10). */
  newLevelKicker: withTextSize('number', role('word', '900', 44, 40, -1.5)),
  /** The stamped number of the new Level screen (board 10). */
  newLevelNumber: withTextSize('fixed', role('word', '900', 220, 198, -10)),
  /** «Рівень N — назва» under the stamped number of the new Level screen. */
  newLevelTitle: withTextSize('number', role('word', '900', 26, 28.6)),
  /** The line under the title of the new Level screen. */
  newLevelLine: role('ui', '600', 15, 21),
  /** The Level's number in the ring of the Profile's Level card. */
  levelNumber: withTextSize('fixed', role('word', '900', 44, 44)),
  /** The word under the Level's number in its ring. */
  levelLabel: withTextSize('fixed', role('word', '700', 12, 12, 1.5, 'uppercase')),
  /** The Level's name on the Profile's Level card. */
  levelName: withTextSize('number', role('word', '900', 19, 20.8)),
  /** The XP towards the next Level on the Profile's Level card. */
  levelXp: role('ui', '600', 15, 19.3),
  /** The first Level of a range in the wedge of a card in the Profile's Levels row. */
  ladderNumber: withTextSize('fixed', role('word', '900', 26, 26)),
  /** A Level name on a card in the Profile's Levels row. */
  ladderName: withTextSize('number', role('word', '900', 15, 17.1)),
  /** A range of Levels on a card in the Profile's Levels row, such as «Рівні 5–9». */
  ladderCaption: withTextSize('number', role('ui', '600', 12, 14)),
  /** The Level and the XP to the next name under the Profile's Levels row. */
  ladderLine: role('word', '700', 12, 14.2, 1.5, 'uppercase'),
  /** The Profile's giant red Streak, set solid as on `SlovoApp` profile (60/.9). */
  profileStreak: withTextSize('fixed', role('word', '900', 60, 54, -2)),
  /** «Відзнаки» over the Profile's Badges (`SlovoApp` profile). */
  profileBadgesHeading: role('word', '800', 15, 15),
  /** The words beside the Profile's giant Streak. */
  profileStreakLabel: withTextSize('number', role('word', '800', 15, 16.9)),
  /** The paused Streak's ghost number in the corner of the Profile's Break card (p1). */
  breakGhost: withTextSize('fixed', role('word', '900', 170, 170)),
  /** «ПЕРЕРВА» on the Break card. */
  breakKicker: role('word', '800', 15, 15, 1.5),
  /** «Серія N на паузі» on the Break card. */
  breakPaused: withTextSize('number', role('word', '900', 26, 27)),
  /** The Break's last day on the Break card. */
  breakUntil: role('ui', '500', 15, 21),
  /** The next Break's date under the Break card's strip. */
  breakNext: role('ui', '500', 15, 20.8),
  /** «Заморозка серії» over the Streak freeze card (p2). */
  freezeTitle: role('word', '900', 19, 20.9),
  /** The cream chip of the freezes held on the Streak freeze card. */
  freezeChip: withTextSize('number', role('word', '800', 12, 12)),
  /** What a freeze does, on the Streak freeze card. */
  freezeText: role('ui', '400', 15, 22),
  /** The number of a day in the Streak freeze card's strip. */
  freezeDay: withTextSize('number', role('ui', '700', 15, 18.5)),
  /** The big number of a tile under the Streak freeze card. */
  freezeNumber: withTextSize('tile', role('word', '900', 26, 26)),
  /** The caption under a tile's big number, declined by it. */
  freezeCaption: role('ui', '500', 15, 18.5),
  /** The name of the screen before, beside the back tile that returns to it. */
  backLink: withTextSize('number', role('ui', '500', 15, 18.2)),
  /** The label of an action a list row's swipe shows. */
  swipeAction: withTextSize('number', role('ui', '700', 15, 18.2)),
  /** The «Повторити» tag of an Entry due for review. */
  reviewTag: withTextSize('number', role('word', '800', 12, 12, 1, 'uppercase')),
  /** The label over a form of a Correction: «Так часто кажуть», «Українською краще». */
  formLabel: role('ui', '600', 12, 12, 0.5),
  /** A Correction's non-standard form, struck through, from 26 on `titleScale`. */
  nonStandardForm: role('word', '800', 26, 28.17),
  /** A Correction's explanation, also in an expanded Round of the Game Review. */
  explanation: role('ui', '400', 15, 22),
  /** The Entry's Lemma over a sheet, such as the Collection sheet. */
  sheetLemma: role('word', '600', 19, 22.8),
  /** A text button of a sheet: «+ Нова колекція», a field's «Створити». */
  textButton: role('ui', '700', 19, 22.4),
  /** What the reader types in a field. */
  fieldText: role('ui', '500', 15, 18.8),
  /** The label over a field, and a small label of a form. */
  fieldLabel: role('ui', '600', 15, 19.3),
  /** What is wrong with a field's value, under it. */
  fieldProblem: role('ui', '600', 15, 19.6),
  /*
   * The Share Card's roles at the Story's scale; the card scales each by its
   * width, keeping the role's line height as a share of its size.
   */
  /** The giant glyph behind a Share Card's text. */
  shareGiant: withTextSize('still', role('word', '900', 320, 320, -8)),
  /** The kicker over a Share Card's headline. */
  shareKicker: withTextSize('still', role('word', '800', 12, 15.6, 1.5, 'uppercase')),
  /** A Share Card's headline, with room above its glyphs for a Stress mark over a tall vowel. */
  shareHeadline: withTextSize('still', role('word', '900', 44, 48.4, -1)),
  /** A Share Card's reading text. */
  shareSub: withTextSize('still', role('ui', '500', 12, 16.8)),
  /** A label of a Share Card: over a form, under a stat. */
  shareLabel: withTextSize('still', role('ui', '600', 12, 16.8)),
  /** A form on a Share Card under its label, such as the non-standard form. */
  shareForm: withTextSize('still', role('word', '500', 19, 26.6)),
  /** A number of the Weekly Recap on its Share Card. */
  shareStat: withTextSize('still', role('word', '900', 19, 23.2)),
  /** The watermark at the foot of a Share Card. */
  shareWatermark: withTextSize('still', role('ui', '600', 12, 14.4)),
  /** The giant letter behind the About screen's red panel. */
  aboutGiant: withTextSize('still', role('word', '900', 220, 220)),
  /** The app's name on the About screen's red panel. */
  aboutName: withTextSize('number', role('word', '900', 26, 26, -1)),
  /** What SLOVO is, on the About screen's card. */
  aboutDescription: role('word', '500', 19, 25.9),
  /** Settings' title beside its back tile (design `SlovoApp`, Settings). */
  settingsTitle: withTextSize('number', role('word', '800', 19, 19)),
  /** The title of a screen that a Settings row opens, beside its back tile. */
  settingsSubTitle: withTextSize('number', role('word', '800', 19, 20.9)),
  /** The number between a stepper's − and + (board 11, 90). */
  stepperValue: withTextSize('number', role('word', '900', 64, 64, -2)),
  /** The − or + on a stepper's tile. */
  stepperGlyph: withTextSize('number', role('word', '900', 26, 26)),
  /** The large sample of an option screen, such as the Daily Goal's number (board 11, 85). */
  optionSample: withTextSize('number', role('word', '900', 56, 56)),
  /** An option's label in the list of an option screen. */
  optionLabel: role('ui', '600', 15, 15),
  /** The hero Word's Definition under its Lemma on the onboarding welcome. */
  heroDefinition: role('word', '500', 19, 25),
  /** A weekday's letters over a column of the Active Days calendar. */
  calendarWeekday: withTextSize('number', role('ui', '700', 12, 14.2)),
  /** A day's number on its tile of the Active Days calendar. */
  calendarDay: withTextSize('number', role('word', '800', 15, 18.5)),
  /** A hint under a control: why it is off, or what was refused. */
  hint: role('ui', '400', 15, 22),
  /** A letter on its chip of a Round's chips form. */
  chipLetter: role('word', '900', 26, 30),
  /** A word on its chip of a Round's chips form, smaller so an expression of 8 words fits. */
  chipWord: role('word', '800', 19, 23.2),
  /** The text of a small label chip, such as a Correction Type. */
  labelChip: withTextSize('number', role('ui', '700', 12, 14.6)),
  /** The label under the Streak's number on its red tile of the Weekly Recap. */
  recapLabelMarked: role('ui', '600', 12, 14),
  /** The label under the icon of a tile of an Entry's action row, «Улюблене». */
  actionLabel: role('ui', '600', 12, 12),
  /** The line under an Entry's action row that says where the Entry is kept. */
  actionHint: role('ui', '600', 15, 18),
  /** The shout on the closed card of the Word of the Day, «ЛОВИ СЛОВО!». */
  heroShout: withTextSize('number', role('word', '900', 44, 41.8, -1.5, 'uppercase')),
  /** The kicker over the Lemma of the Word of the Day on a red ground, such as «СЛОВО ДНЯ · 3 ЛИСТОПАДА». */
  heroKicker: withTextSize('number', role('word', '800', 12, 12, 2, 'uppercase')),
  /** The kicker of a tabbed Entry card, «СЛОВО ДНЯ · 7.11», «ВИПРАВЛЕННЯ» (boards p1, XEntry2). */
  cardKicker: withTextSize('number', role('word', '800', 12, 14.8, 1.5, 'uppercase')),
  /** The label over a form on a Correction card: «Так часто кажуть · калька», «Українською краще» (XEntry2 e6). */
  correctionFormLabel: role('ui', '700', 12, 12),
  /** A Correction's non-standard form on its card, under the red strike, from 26 on `titleScale` (XEntry2 e6). */
  correctionStruck: role('word', '800', 26, 28.6),
  /** A Correction's standard form in «Як краще», from 32 on `titleScale` (XEntry2 e6: line 1.05). */
  correctionStandard: role('word', '900', 32, 33.5, -0.9),
  /** A Correction's explanation in «Чому» (XEntry2 e6). */
  correctionWhy: role('ui', '500', 19, 27.6),
  /** A sentence of a Correction's example pair in «Приклади» (XEntry2 e6). */
  correctionExample: role('ui', '500', 19, 27.9),
  /**
   * The marked standard form in the standard sentence of «Приклади».
   * The board sets it in bold; the Edition ships Onest up to 700.
   */
  correctionExampleStrong: role('ui', '700', 19, 27.9),
  /** The big red opening quote mark over the Example in the tabbed Word card's «Приклад» (board p1). */
  exampleMark: withTextSize('still', role('word', '900', 54, 26)),
  /** The small label over the chips in the tabbed Word card's «Звʼязки», «Синоніми» (board p1). */
  linksLabel: role('ui', '700', 12, 12),
  /** A Synonym or an antonym on its chip in the tabbed Word card's «Звʼязки» (board p1). */
  linkChip: role('ui', '700', 15, 15),
  /** The giant letter behind the card of the Word of the Day: the Lemma's first, or «?» while it is closed. */
  giantLetter: role('word', '900', 360, 360),
  /** The giant letter behind the red panel on top of Entry details. */
  panelLetter: role('word', '900', 420, 420),
  /** The Dashboard's giant «?» behind the hero while it is closed. */
  dashboardQuestion: role('word', '900', 560, 560),
  /** The Dashboard hero's kicker, such as «СЛОВО ДНЯ · 2.11». */
  dashboardKicker: withTextSize('number', role('word', '800', 12, 12, 2, 'uppercase')),
  /** The Dashboard hero's shout, «ЛОВИ СЛОВО!», on two lines. */
  dashboardShout: withTextSize('fixed', role('word', '900', 50, 47.5, -2, 'uppercase')),
  /** The Lemma in capitals on the open Dashboard hero. */
  dashboardLemma: withTextSize('fixed', role('word', '900', 50, 50, -1.5, 'uppercase')),
  /** The line under the shout or the Lemma on the Dashboard hero. */
  dashboardSubtitle: withTextSize('number', role('ui', '600', 15, 20.25)),
  /** The Stress and part of speech on the open Dashboard hero's card. */
  dashboardWordLine: withTextSize('number', role('ui', '600', 15, 15)),
  /** «РІДКІСТЬ 3 З 5» at the foot of the open Dashboard hero's card. */
  dashboardRarity: withTextSize('number', role('word', '700', 12, 12, 1.5, 'uppercase')),
  /** The short Definition on the open Dashboard hero's card. */
  dashboardDefinition: withTextSize('fixed', role('ui', '600', 19, 26.6)),
  /** The closed Dashboard hero's ink button, «РОЗКРИЙ СЛОВО». */
  dashboardButton: withTextSize('number', role('word', '900', 15, 15, 0.5, 'uppercase')),
  /** The open Dashboard hero's «ЩЕ ПРО СЛОВО →», a size under «РОЗКРИЙ СЛОВО». */
  dashboardToCardButton: withTextSize('number', role('word', '900', 15, 15, 0.5, 'uppercase')),
  /** A block's title on the Dashboard, such as «Як настрій?». */
  blockTitle: withTextSize('number', role('word', '800', 15, 15)),
  /** The count or note at the end of a block's title on the Dashboard. */
  blockNote: withTextSize('number', role('ui', '500', 15, 15)),
  /** `blockNote` whose text grows up to the text cap with the phone's text size. */
  moodNote: role('ui', '500', 15, 15),
  /** A Mood's name on its tile. */
  moodName: withTextSize('number', role('ui', '700', 15, 15)),
  /** The date column of «Попередні слова», «31» over «жов». */
  previousDate: withTextSize('number', role('ui', '600', 12, 14.4)),
  /** The Lemma of a row of «Попередні слова». */
  previousWord: role('word', '800', 19, 20.9),
  /** The short Definition of a row of «Попередні слова». */
  previousDefinition: role('ui', '400', 15, 19.5),
  /** A Curated Collection's name on its tile of the Categories rail. */
  categoryName: withTextSize('number', role('word', '800', 12, 13.8)),
  /** «24 слова» on a tile of the Categories rail. */
  categoryCount: withTextSize('number', role('ui', '500', 12, 12)),
  /** A grid screen's title, «Категорії» (board 05.2 k1). */
  gridTitle: withTextSize('number', role('word', '900', 26, 26, -1)),
  /** The count on a grid screen title's baseline, «16». */
  gridCount: role('ui', '600', 15, 15),
  /** A Category's name on its tile of the k1 grid, hyphenated. */
  gridTileName: withTextSize('number', role('word', '800', 12, 13.8)),
  /** A Correction Type's name on its tile of the Corrections rail. */
  correctionName: role('word', '800', 15, 17.3),
  /** The kicker beside the icon tile on a rail screen's hero, «ВИПРАВЛЕННЯ · 4 приклади». */
  railKicker: role('word', '700', 12, 12, 2),
  /** A rail screen's title on its hero, «Суржик». */
  railTitle: withTextSize('number', role('word', '900', 44, 44.9, -1)),
  /** The line under a rail screen's title. */
  railDescription: role('ui', '500', 15, 21),
  /** «РОЗІБРАНО 0 З 4» over a rail screen's progress bar. */
  railProgress: role('word', '800', 12, 12, 1.5, 'uppercase'),
  /** The add button on a Curated Collection's hero, «ДОДАТИ». */
  railAdd: role('word', '900', 12, 12, 0.5, 'uppercase'),
  /** The type chip on a Correction's card, «суржик». */
  railChip: role('word', '700', 12, 12, 0.5),
  /** A small label on a card: «ТАК ЧАСТО КАЖУТЬ», «УКРАЇНСЬКОЮ КРАЩЕ». */
  railLabel: role('word', '700', 12, 12, 1.5, 'uppercase'),
  /** The struck non-standard form on a Correction's card. */
  railStruck: role('ui', '600', 19, 24.7),
  /** The ink button on a Correction's card, «ВІДПОВІДЬ». */
  railButton: role('word', '900', 12, 12, 0, 'uppercase'),
  /** The standard form in a Correction card's revealed block. */
  railStandard: role('word', '900', 19, 22.8, -0.3),
  /** The explanation in a Correction card's revealed block. */
  railNote: role('ui', '500', 15, 21),
  /** «Категорія» over a quiet Category's name on its hero (k3). */
  quietLabel: role('ui', '600', 15, 20.3),
  /** A quiet Category's name on its hero (k3). */
  quietTitle: withTextSize('number', role('word', '800', 26, 28.1, -0.5)),
  /** The line under a quiet Category's name (k3). */
  quietDescription: role('ui', '400', 15, 21.75),
  /** The Lemma of a plain row on a quiet Category's screen (k3). */
  quietWord: role('word', '800', 19, 20.9),
  /** The short Definition under it, the gloss. */
  quietGloss: role('ui', '400', 15, 19.5),
  /** The Lemma on a word card of a Curated Collection's screen. */
  railWord: role('word', '800', 19, 20.9),
  /** The «ЗНАЮ» stamp on a known word's card. */
  railKnown: role('word', '800', 12, 12, 1, 'uppercase'),
  /** The Stress and part of speech on a word card. */
  railMeta: role('ui', '500', 15, 15),
  /** The Definition on a word card. */
  railMeaning: role('ui', '400', 15, 21),
} as const satisfies Record<string, TypeRoleSpec>;

export type TypeRole = keyof typeof typeRoles;

/**
 * How far above the baseline the word family's tallest capital mark rises
 * (Ї; Й's breve is just below), and how far its descent falls, in em.
 * Measured in Unbounded Black.
 */
const WORD_CAPITAL_MARK_TOP = 1.01;
const WORD_DESCENT = 0.245;
/** The word family's ascent in em (Unbounded's hhea and typo ascender, 995 of 1000). */
const WORD_ASCENT = 0.995;

/**
 * How far iOS draws a word role's line above where the boards' CSS draws it.
 * CSS centres the font's ascent and descent in a line set tighter than the
 * font; iOS lays it from the line's foot, keeping the whole descent there, so
 * the glyphs ride half the difference high: «ВИПРАВЛЕННЯ» sat a point and a
 * third over the middle of the corner tiles beside it. A text that must sit
 * level with something beside it moves down by this much on iOS.
 */
export function tightLineDrop(name: TypeRole): number {
  const { family, size, lineHeight } = typeRoles[name];
  if (family !== 'word') return 0;
  const drop = ((WORD_ASCENT + WORD_DESCENT) * size - lineHeight) / 2;
  return drop > 0 ? Math.round(drop * 100) / 100 : 0;
}

/** The size a type role is drawn at: its font size and line height. */
export interface DrawnSize {
  readonly fontSize: number;
  readonly lineHeight: number;
}

/**
 * The room a word role needs above its line for a capital Й or Ї, drawn at
 * `drawn`, the role's own size unless given. iOS cuts a line set tighter
 * than the font from the top and keeps the descent at the bottom, so a breve
 * or dots over a capital fall outside the text's box and are clipped:
 * «МОВНИЙ» showed «МОВНИИ». Any word role can start with a capital, so each
 * one set tighter than the font gets the room, capitalised or not.
 */
export function capitalMarkRoom(name: TypeRole, drawn: DrawnSize = roleSize(name)): number {
  if (typeRoles[name].family !== 'word') return 0;
  return Math.max(
    0,
    Math.ceil((WORD_CAPITAL_MARK_TOP + WORD_DESCENT) * drawn.fontSize - drawn.lineHeight),
  );
}

/**
 * The top padding that holds a word role's capital marks, drawn at `drawn`,
 * and the top margin that pulls the line back to where the board sets it.
 */
export function capitalMarkStyle(name: TypeRole, drawn: DrawnSize = roleSize(name)) {
  const room = capitalMarkRoom(name, drawn);
  return room > 0 ? { paddingTop: room, marginTop: -room } : {};
}

/**
 * A type role drawn at `fontSize`, for text that scales a role itself: the
 * line height keeps its share of the size, and the capital marks get the
 * room they need at that size.
 */
export function roleAt(name: TypeRole, fontSize: number) {
  const { size, lineHeight } = typeRoles[name];
  const drawn = { fontSize, lineHeight: (lineHeight * fontSize) / size };
  return { ...drawn, ...capitalMarkStyle(name, drawn) };
}

/**
 * The text style of a type role in the given tokens' families. A word role
 * set tighter than the font carries `capitalMarkStyle`, so the marks draw
 * whole and the line stays where the board sets it. A component that sets
 * its own top margin on such a role adds the room's negative to it.
 */
export function typeStyle(name: TypeRole, tokens: Pick<DesignTokens, 'fontFamilies'>) {
  const { family, size, weight, lineHeight, letterSpacing, textTransform } = typeRoles[name];
  return {
    fontFamily: tokens.fontFamilies[family],
    fontSize: size,
    fontWeight: weight,
    lineHeight,
    letterSpacing,
    textTransform,
    ...capitalMarkStyle(name),
  };
}

/**
 * The props that make a text in a type role follow the phone's text size by
 * the role's rule: grow up to its cap, or keep its size at every text size.
 * Every text set in a role spreads them beside `typeStyle`, so the rule lives
 * in the role alone.
 */
export function roleTextSize(
  name: TypeRole,
): { readonly maxFontSizeMultiplier: number } | { readonly allowFontScaling: false } {
  const rule = typeRoles[name].textSize;
  return rule === 'still'
    ? { allowFontScaling: false }
    : { maxFontSizeMultiplier: fontScaleCap[rule] };
}

/**
 * How much larger the UI family's digits are drawn than the text around them
 * in the word family: Unbounded's capitals stand 786 units tall and Onest's
 * figures 724, so a digit drawn in Onest at 1.085 times the size stands as
 * tall as the capitals beside it.
 */
export const digitFaceScale = 786 / 724;

/**
 * The face of the digits inside text set in the word family: the UI family,
 * whose «0» is a narrow oval, where the word family's «0» reads as the letter
 * «О» (owner's answer of 29.11). At `fontSize` it is drawn
 * `digitFaceScale` times larger. Empty when both slots name one family, or
 * the text is not in the word family.
 */
export function digitFace(
  tokens: Pick<DesignTokens, 'fontFamilies'>,
  around: { readonly fontFamily?: string | undefined; readonly fontSize?: number | undefined },
) {
  const { word, ui } = tokens.fontFamilies;
  if (ui === undefined || word === ui || around.fontFamily !== word) return undefined;
  return {
    fontFamily: ui,
    ...(around.fontSize === undefined ? {} : { fontSize: around.fontSize * digitFaceScale }),
  };
}

/** A type role's size and line height alone, for text that scales them itself. */
export function roleSize(name: TypeRole): DrawnSize {
  const { size, lineHeight } = typeRoles[name];
  return { fontSize: size, lineHeight };
}

/**
 * The one fixed type scale of the cards' titles at M, «Як у системі»,
 * largest first. A title starts at its role's step and, when its
 * widest word or its lines do not fit, takes the next lower step, never a size
 * between two. At a larger in-app text size, or in the compact layout, every
 * step grows or shrinks by the same factor as the Lemma.
 */
export const titleScale = [50, 44, 40, 36, 32, 28, 26, 24, 22, 20] as const;

/**
 * A card title's start size at the Lemma's size: its role's size at M, grown
 * or shrunk as the Lemma is from its own, so every title keeps its step of
 * `titleScale` at every text size.
 */
export function titleSize(name: TypeRole, lemma: DrawnSize): DrawnSize {
  const factor = lemma.fontSize / textSizeSteps.system.lemma;
  const { size, lineHeight } = typeRoles[name];
  return { fontSize: size * factor, lineHeight: lineHeight * factor };
}

/**
 * The hard offset shadow under a pressed tile or button: no blur, the edge
 * colour straight below. Pressed, the tile drops by the difference, so its
 * bottom edge stays where it was.
 */
export const offsetShadow = {
  rest: { depth: 5 },
  pressed: { depth: 1, translateY: 4 },
  /** A key of an on-screen keyboard: a shallower edge, pressed down to the same thin one. */
  key: { depth: 3, translateY: 2 },
  /** A big card, as the Daily Crossword's: a deeper edge, pressed down to the same thin one. */
  card: { depth: 6, translateY: 5 },
} as const;

/** The edge colour of a tile's offset shadow: `accentEdge` under red, `tileEdge` under the rest. */
export function shadowEdge(colors: ColorTokens, onAccent: boolean): string {
  return onAccent ? colors.accentEdge : colors.tileEdge;
}

/** The halftone raster: ink dots of this radius on a square grid of this cell. */
export const halftone = { dot: 'rgba(20, 12, 10, 0.22)', radius: 1.1, cell: 6 } as const;

/** A wedge shape as polygon points, each `[x, y]` a fraction of the box. */
export type Wedge = readonly (readonly [number, number])[];

/** The design's wedge cuts. */
export const wedges = {
  /** A right edge narrower than the left: the toast. */
  wedge: [
    [0, 0],
    [1, 0.3],
    [1, 0.7],
    [0, 1],
  ],
  /** The logo's wedge at the top of the Feed: a right edge narrower than the left. */
  logo: [
    [0, 0],
    [1, 0.22],
    [1, 0.78],
    [0, 1],
  ],
  /** The ink «ЗНАЮ» wedge at a swiped card's left edge: its right edge narrower. */
  swipeKnown: [
    [0, 0],
    [1, 0.18],
    [1, 0.82],
    [0, 1],
  ],
  /** The light «НЕ ЗНАЮ» wedge at a swiped card's right edge: its left edge narrower. */
  swipeUnknown: [
    [0, 0.18],
    [1, 0],
    [1, 1],
    [0, 0.82],
  ],
  /** The Streak's mark in its pill: a cut gem, pointed at the top. */
  streak: [
    [0.5, 0.04],
    [0.875, 0.54],
    [0.667, 0.96],
    [0.333, 0.96],
    [0.125, 0.54],
    [0.375, 0.38],
  ],
  /** The two chevrons under the end-of-Cycle card, which point down to swipe on. */
  swipeOn: [
    [0, 0],
    [0.5, 0.333],
    [1, 0],
    [1, 0.267],
    [0.5, 0.6],
    [0, 0.267],
  ],
  swipeOnLower: [
    [0, 0.4],
    [0.5, 0.733],
    [1, 0.4],
    [1, 0.667],
    [0.5, 1],
    [0, 0.667],
  ],
  /** The check mark on a swiped card's «ЗНАЮ» wedge; drawn on the design's 26 × 22 box. */
  check: [
    [0, 12 / 22],
    [4 / 26, 8 / 22],
    [10 / 26, 14 / 22],
    [22 / 26, 0],
    [1, 4 / 22],
    [10 / 26, 1],
  ],
  /** The loader's wedge: a right edge narrower than the left, from the middle. */
  loader: [
    [0, 0],
    [1, 0.25],
    [1, 0.75],
    [0, 1],
  ],
  /** The answer banner of a Round (board «slogo game last»): the whole foot of the screen, its top rising to the right. */
  answerBanner: [
    [0, 0.18],
    [1, 0],
    [1, 1],
    [0, 1],
  ],
  /** A slanted band: the toast's mark. */
  band: [
    [0, 0],
    [1, 0.25],
    [1, 1],
    [0, 0.75],
  ],
  /** A bar slanted forward: the rule under a Word's Lemma and the mark over the selected tab of an Entry card (board p1). */
  slant: [
    [0.03, 0],
    [1, 0],
    [0.97, 1],
    [0, 1],
  ],
  /** A box with its bottom right corner cut up. */
  cut: [
    [0, 0],
    [1, 0],
    [1, 0.8],
    [0, 1],
  ],
  /** A band whose top rises to the right: the Share Card's footer. */
  rise: [
    [0, 0.3],
    [1, 0],
    [1, 1],
    [0, 1],
  ],
  /** A Life in the Round's header on the ground (board «slogo game last»): an upright hexagon. */
  lifeHex: [
    [0.5, 0],
    [1, 0.3],
    [1, 0.62],
    [0.5, 1],
    [0, 0.62],
    [0, 0.3],
  ],
  /** A shield, pointed at the bottom. */
  shield: [
    [0, 0],
    [1, 0],
    [1, 0.64],
    [0.5, 1],
    [0, 0.64],
  ],
  /** A hexagon lying on its side: the Streak Badges. */
  hexagon: [
    [0.25, 0.03],
    [0.75, 0.03],
    [1, 0.5],
    [0.75, 0.97],
    [0.25, 0.97],
    [0, 0.5],
  ],
  /** A box whose bottom edge falls to the left: the red panel on top of Entry details. */
  panel: [
    [0, 0],
    [1, 0],
    [1, 0.86],
    [0, 1],
  ],
  /** The Dashboard hero's red ground: its bottom edge falls to the left from 90% of the right edge. */
  dashboardHero: [
    [0, 0],
    [1, 0],
    [1, 0.9],
    [0, 1],
  ],
  /** A spark from the Mascot's megaphone in the Dashboard's hero: a diamond whose top and bottom stand left of centre (the board's `slLeaf`). */
  spark: [
    [0, 0.5],
    [0.45, 0],
    [1, 0.5],
    [0.45, 1],
  ],
  /** The ink plate under the Dashboard's logo: a left edge shorter than the right. */
  logoPlate: [
    [0, 0.16],
    [1, 0],
    [1, 1],
    [0, 0.84],
  ],
  /** The slanted chevron at the end of a row of «Попередні слова» and of a settings row that opens a screen. */
  chevron: [
    [0, 0],
    [0.4, 0],
    [1, 0.5],
    [0.4, 1],
    [0, 1],
    [0.6, 0.5],
  ],
  /** A diamond standing on its point: the Level Badges. */
  diamond: [
    [0.5, 0],
    [1, 0.5],
    [0.5, 1],
    [0, 0.5],
  ],
} as const satisfies Record<string, Wedge>;

/** A cubic Bézier easing curve, as CSS `cubic-bezier(x1, y1, x2, y2)` takes it. */
export type Easing = readonly [number, number, number, number];

/** CSS `ease`, for the motions the design gives no curve. */
const ease: Easing = [0.25, 0.1, 0.25, 1];

/** The design's motions: durations in milliseconds and their curves. */
export const motion = {
  press: { duration: 80, easing: ease },
  screen: { duration: 500, easing: [0.2, 0.8, 0.2, 1] },
  fly: { duration: 600, easing: [0.2, 0.9, 0.25, 1.15] },
  toast: { duration: 350, easing: [0.2, 0.9, 0.3, 1.1] },
  /** The design's `slToast` of board 09 (XSaved): the plate toast rises in 400 ms. */
  plateToast: { duration: 400, easing: [0.2, 0.9, 0.3, 1] },
  /** The design's `slToastD` (XSettings m6): the offline plate drops in from above in 400 ms. */
  offlinePlate: { duration: 400, easing: [0.2, 0.9, 0.3, 1.1] },
  /**
   * A Badge's stamp (XBadges «Штамп»), once, after a short wait: the hit,
   * about 0.7 s, then the rest, about 1.1 s. The frames carry their own
   * spring, so the time runs even.
   */
  badgeStamp: { duration: 1800, easing: [0, 0, 1, 1], delay: 150 },
  /** The Level ring fills to the reader's progress. */
  ring: { duration: 1100, easing: [0.2, 0.8, 0.2, 1] },
  /**
   * A sheet rises `overshoot.distance` points past its place in the first
   * `overshoot.share` of its slide (`slSheet`), then settles; a drag on its top
   * past `close.distance` points, or a downward flick of `close.velocity`
   * points per second whatever its length, closes it.
   */
  sheet: {
    duration: 450,
    easing: [0.2, 0.9, 0.3, 1],
    overshoot: { distance: 10, share: 0.72 },
    close: { distance: 96, velocity: 800 },
    /** How long the sheet takes to ease to a new height when what it shows changes. */
    resize: 300,
  },
  pop: { duration: 300, easing: ease },
  /** One beat of the loader's wedges, from short to tall and back. */
  loader: { duration: 800, easing: [0.42, 0, 0.58, 1] },
  /** The toggle's knob slides over and overshoots. */
  switch: { duration: 280, easing: [0.3, 1.9, 0.5, 1] },
  /** Rows rise this far into place, one after another. */
  cascade: { duration: 400, easing: ease, rise: 16 },
  /** The tab indicator stretching in under the tab it moves to. */
  tab: { duration: 300, easing: [0.3, 1.6, 0.5, 1] },
  /** The red band sweeping over a screen as it enters. */
  sweep: { duration: 500, easing: [0.6, 0, 0.3, 1] },
  /** The Mood check-in folds to today's line, or opens its chips again, and the new part rises in. */
  collapse: { duration: 250, easing: ease, rise: 8 },
  /**
   * «Нагору»: a long list glides back to its top, slow enough to read the rows
   * passing by, easing in and out; the button fades in and out with `pop`.
   */
  scrollToTop: { duration: 650, easing: [0.45, 0, 0.25, 1] },
  /** Under Reduce Motion every motion is this one fade. */
  reduceMotion: { duration: 300, easing: ease },
} as const satisfies Record<
  string,
  {
    readonly duration: number;
    readonly easing: Easing;
    readonly rise?: number;
    readonly delay?: number;
    readonly overshoot?: { readonly distance: number; readonly share: number };
    readonly close?: { readonly distance: number; readonly velocity: number };
    readonly resize?: number;
  }
>;

/**
 * A screen's entrance (the design's `slScr` and `slSweep`), in fractions of
 * the screen's width: the screen slides in by `shift` points while its
 * slanted left edge, `slant` wider at the bottom than at the top, wipes from
 * the right edge `travel` across; a red band of `band.width` sweeps over it,
 * slanted by `band.skewX`, from `band.from` to `band.to` of its own width.
 */
export const screenEnter = {
  shift: 30,
  slant: 0.25,
  travel: 1.4,
  band: { width: 0.45, skewX: '-18deg', from: -1.7, to: 2.8 },
} as const;

/** The Mascot's width in points; its height follows the Edition's vector. */
export const mascotWidth = 130;

/**
 * Where the Mascot's figure stands at one point of its motion: `at` from 0 to
 * 1 through the cycle, a shift in points, a turn in degrees and a scale. What
 * a frame leaves out stays at rest.
 */
export interface MascotFrame {
  readonly at: number;
  readonly y?: number;
  readonly rotate?: number;
  readonly scaleX?: number;
  readonly scaleY?: number;
}

/**
 * The Mascot's motion in each state, from the design's keyframes (`rpBob`,
 * `rpBreath`, `rpShout`, `rpHop`, `rpPop`, `rpSquish`, `rpSway`), turning
 * about 30% across and 60% down the figure. As in CSS, `easing` eases each
 * step from one frame to the next, not the whole cycle. `loop` repeats, `alternate` goes
 * back and forth, `once` plays and holds its end. The hat-off state is still,
 * and under Reduce Motion every state is the one fade of `motion.reduceMotion`.
 */
export const mascotMotion = {
  waits: {
    duration: 2400,
    repeat: 'loop',
    easing: [0.42, 0, 0.58, 1],
    frames: [{ at: 0 }, { at: 0.5, y: -5 }, { at: 1 }],
  },
  sleeps: {
    duration: 3000,
    repeat: 'loop',
    easing: [0.42, 0, 0.58, 1],
    frames: [{ at: 0 }, { at: 0.5, scaleX: 1.04, scaleY: 0.97 }, { at: 1 }],
  },
  shouts: {
    duration: 320,
    repeat: 'alternate',
    easing: [0.42, 0, 0.58, 1],
    frames: [{ at: 0 }, { at: 1, scaleX: 1.07, scaleY: 1.07, rotate: -3 }],
  },
  happy: {
    duration: 800,
    repeat: 'loop',
    easing: ease,
    frames: [{ at: 0 }, { at: 0.4, y: -12, rotate: -4 }, { at: 1 }],
  },
  celebrates: {
    duration: 550,
    repeat: 'loop',
    easing: ease,
    frames: [{ at: 0 }, { at: 0.4, y: -12, rotate: -4 }, { at: 1 }],
  },
  surprised: {
    duration: 450,
    repeat: 'once',
    easing: ease,
    frames: [
      { at: 0, scaleX: 0.7, scaleY: 0.7 },
      { at: 0.6, scaleX: 1.15, scaleY: 1.15 },
      { at: 1 },
    ],
  },
  cringes: {
    duration: 500,
    repeat: 'once',
    easing: ease,
    frames: [{ at: 0 }, { at: 0.4, scaleX: 0.86, scaleY: 1.08 }, { at: 1, scaleX: 0.94 }],
  },
  sad: {
    duration: 3200,
    repeat: 'loop',
    easing: [0.42, 0, 0.58, 1],
    frames: [{ at: 0 }, { at: 0.5, rotate: 3 }, { at: 1 }],
  },
  hatOff: undefined,
} as const satisfies Record<
  MascotState,
  | {
      readonly duration: number;
      readonly repeat: 'loop' | 'alternate' | 'once';
      readonly easing: Easing;
      readonly frames: readonly MascotFrame[];
    }
  | undefined
>;

/**
 * How the rays of a shouting or celebrating Mascot flicker (`rpRay` in
 * `Rupor.dc.html`): down to a quarter and back in `duration`, each half in two
 * steps (`steps(2)`), so a cycle holds these four opacities in equal parts.
 */
export const mascotRayFlicker = { duration: 450, opacities: [1, 0.625, 0.25, 0.625] } as const;

/**
 * How the Core poses the Mascot's parts in some states: the turn of the whole
 * figure about the Edition's pivot, in degrees, and how far the hat drops.
 */
export const mascotPose = { sadTurn: 14, hatOffTurn: 26, cringeHatDrop: 4 } as const;

/**
 * How each mark of a sleeping Mascot drifts (`rpZ` in `Rupor.dc.html`): in a
 * `duration` cycle it fades in to the middle and out again, each half eased,
 * while it rises from `from` to `to` in the vector's units; the n-th mark
 * starts `delays[n]` late and stands still until then, as the design's does.
 */
export const mascotSleepMarks = {
  duration: 2400,
  delays: [0, 800],
  easing: ease,
  from: { x: 0, y: 6 },
  to: { x: 6, y: -8 },
} as const;

/**
 * How far, in the vector's units, the Mascot's parts may reach past its frame
 * without being cut, as the design's `overflow:visible` lets them: confetti,
 * a tall holiday hat, a star on a stick.
 */
export const mascotBleed = 24;

/** A `#RRGGBB` colour at the given opacity; any other colour as it is. */
export function withAlpha(color: string, alpha: number): string {
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (hex === null) return color;
  const [r, g, b] = hex.slice(1).map((pair) => parseInt(pair, 16));
  return `rgba(${String(r)}, ${String(g)}, ${String(b)}, ${String(alpha)})`;
}

/** The scrim behind a bottom sheet, from the design: the key ink at 55% in both Themes. */
export const scrim = 'rgba(20, 12, 10, 0.55)';

/** The 4-pt spacing grid. */
export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32 } as const;

/**
 * The Word card's type sizes at each step of the three-step text size ladder,
 * before the OS text size: «Як у системі» at the base step, the
 * hero word and the reading text at their base size, «Більший» and
 * «Найбільший» at 1.15 and 1.3 times it. The OS text size scales
 * them within `fontScaleCap.text`.
 */
export const textSizeSteps: Readonly<
  Record<
    TextSize,
    { readonly lemma: number; readonly definition: number; readonly example: number }
  >
> = {
  system: { lemma: 44, definition: 19, example: 17 },
  larger: { lemma: 51, definition: 22, example: 20 },
  largest: { lemma: 57, definition: 25, example: 22 },
};

/**
 * The Word card's line heights, as multiples of the type size: the Lemma's
 * leaves room above the glyphs so the Stress mark over a capital or tall
 * vowel isn't clipped; the Definition and the Example take the body's.
 */
export const wordLineHeight = { lemma: 1.3, body: 1.5 } as const;

/** Below this window width the cards take the design's compact iPhone SE layout. */
export const compactWidth = 390;

/** Vertical padding of a row in a list, off the 4-pt grid (the design's 14); also the space under a screen's header or over its list. */
export const rowPadding = 14;

/** The gap between the blocks of a Word card, a result or an empty state, off the 4-pt grid (the design's 18). */
export const blockGap = 18;

/**
 * A meaning's tile in a quiz of three meanings, Yesterday's (board f5) and
 * the Due Quiz's (board 09): its height, radius, padding, gap and border,
 * the check and the cross, the opacity of a faded one, the pop of the right
 * one (from, peak and when it peaks) and the sink and shake of a wrong pick.
 */
export const quizOption = {
  height: 50,
  radius: 14,
  padding: 16,
  /** The room above and below a meaning, so a long one wrapped on lines clears the tile's edges. */
  paddingVertical: 12,
  gap: 10,
  border: 1,
  check: { width: 16, height: 14 },
  cross: 13,
  dimmedOpacity: 0.5,
  pop: { duration: 350, from: 0.6, peak: 1.12, peakAt: 0.6 },
  wrong: { sink: 3, shake: [-8, 7, -4, 3, 0], duration: 400 },
} as const;

/**
 * The empty state (board 09): the Mascot's width, the gap between its blocks,
 * and the space over and under it in the list's room, more under so it sits
 * a little above the middle.
 */
export const emptyState = {
  mascotWidth: 140,
  gap: 16,
  paddingTop: 40,
  paddingBottom: 120,
} as const;

/** The text size scale above which a row puts its value, button or switch under its label, so no word breaks. */
export const STACK_AT_FONT_SCALE = 1.3;

/** The width of a tile of the Dashboard's Correction Types rail, so two and a part show on a phone. */
export const railTileWidth = 152;

/** The smallest side of anything the user taps. */
export const minTouchTarget = 44;

/** How much a button that takes no press is dimmed. */
export const disabledOpacity = 0.5;

/** The opacity a pressed tile fades to where its face does not sink: under Reduce Motion, or with no edge. */
export const pressedFade = 0.7;

/** The heights of a button's face: the boards' 62 pt main button, a 48 pt one on a card (the Due Quiz's «ПОЧАТИ»), and a small one as tall as a tap area. */
export const buttonHeight = { large: 62, medium: 48, small: 44 } as const;

/** The main button's height inside a sheet, a little lower than on a screen. */
export const buttonHeightInSheet = 60;

/** The side of the design's square icon button, and of the icon inside it. */
export const iconButton = { side: 44, icon: 20 } as const;

/** The text on a filled option of the Game and on a destructive swipe action, white in both Themes. */
export const onFill = '#FFFFFF';

/** The colour of a shadow, black in both Themes. */
export const shadowColor = '#000000';
