import { buttonHeight, type Easing } from './base';
import { role, withTextSize, type TypeRoleSpec } from './type-role';

/** The tokens of the Entry: the Word card, its reveal, panels and rows. */

/**
 * An Entry card's reveal (the design's `slFly` and `slCasc` on the Word of the
 * Day): the headline flies in as one from `from`, small and turned, after
 * `headline.delay` ms; then the card's details rise into place one after
 * another at `details.at` ms. The `full` pace, the design's shortened, settles
 * within 1 s whatever the headline; the `fast` one, about a third of it, is
 * for the cards after the first in one visit to the Feed.
 */
export const entryReveal = {
  headlineEasing: [0.2, 0.9, 0.25, 1.2],
  /** The headline starts `x` points across and `y` points down. */
  from: { x: 40, y: 240, scale: 0.15, rotate: -30 },
  full: {
    headline: { duration: 450, delay: 80 },
    details: { at: [500, 560], duration: 300 },
  },
  fast: {
    headline: { duration: 180, delay: 40 },
    details: { at: [220, 240], duration: 130 },
  },
} as const satisfies {
  readonly headlineEasing: Easing;
  readonly from: Record<string, number>;
} & Record<RevealPace, RevealTimings>;

/** How fast an Entry card plays its reveal. */
export type RevealPace = 'full' | 'fast';

/** The timings of one pace of the Entry card's reveal, in ms. */
export interface RevealTimings {
  readonly headline: { readonly duration: number; readonly delay: number };
  readonly details: { readonly at: readonly number[]; readonly duration: number };
}

/**
 * The frame of a tabbed Entry card (boards p1, XEntry2): its corner radius,
 * the width of its ink outline, how far its red offset shadow falls to the
 * right and below (the card keeps that much room on those sides, so nothing
 * clips it), its padding and the gap between its blocks, the red rule under a
 * Word's Lemma, the tab bar of equal columns at its foot (the height of a tab
 * and the line over them), the slanted mark over the selected tab (its
 * height, how far it rises over the line and how far in from each side of the
 * column it stops), the gap between the blocks of a tab's panel, the air
 * between a clamped tab's last whole line and «Детальніше» under it (owner
 * 13.11), and the red wedge of the kicker over the Lemma of the Word of the
 * Day with its gap to the text.
 */
export const entryCardFrame = {
  radius: 24,
  outline: 2.5,
  shadow: 8,
  padding: { top: 20, side: 22, bottom: 18 },
  gap: 16,
  rule: { width: 140, height: 8 },
  /** `nameGap`: the least air between two tab names, held at the largest text size (check 15.11). */
  tabBar: { height: 50, line: 2, nameGap: 8 },
  tabMark: { height: 5, top: -2, inset: '18%' },
  panelGap: 14,
  moreGap: 8,
  /**
   * How wide the fade runs at the end of the last line a clamped tab shows,
   * over the card's ground, so the line reads as going on under «Детальніше».
   */
  moreFade: 72,
  /** The air between an opened tab's text and its scroll bar (owner 14.11). */
  scrollGutter: 12,
  /**
   * The kind plate of every tabbed card, «СИНОНІМИ» or «ПРИСЛІВ'Я»: a red block slanted with its
   * capitals (board XEntry2 and the owner's card 02.12: skewX(-8deg), 3 in from the edge).
   */
  kindPlate: { paddingVertical: 6, paddingHorizontal: 7, skew: '-8deg', inset: 3 },
} as const;

/**
 * A Synonym Row's member list (board XEntry2 e8): the room above and below a
 * member in its row, the hairline between rows (none over the first) and the
 * gap between a member and its shade note.
 */
export const synonymRowList = {
  rowPadding: 13,
  line: 1,
} as const;

/**
 * A Synonym's or an antonym's chip in the tabbed Word card's «Звʼязки» (board
 * p1): a tile outlined in the line colour, raised on a key's edge while a tap opens its Word, else flat.
 */
export const linkChip = {
  padding: { horizontal: 12, vertical: 9 },
  radius: 11,
} as const;

/**
 * A Word Chip, a chip of a Word's card that turns it (ADR 0247): the height
 * and padding of its face, the gap to its chevron or plus, how strong its line
 * is and the dashed one of a Synonym SLOVO has no Word for, and the gaps
 * between chips. A row of chips is 35 high with its edge, so half of `rowGap`
 * above and below makes the 44-point touch target.
 */
export const wordChip = {
  height: 32,
  padding: { horizontal: 10, vertical: 6 },
  inner: 6,
  lineAlpha: 0.28,
  dashed: 1.5,
  plus: 11,
  chevron: { width: 7, height: 10 },
  gap: 8,
  rowGap: 10,
} as const;

/**
 * How one Word Chip shows that it answers a tap: the hop's rise in points, its
 * way up in ms and the spring it lands on, or under Reduce Motion the glow of
 * its edge and ground; how fast a touch stops it, and when it is over.
 */
export const wordChipSignal = {
  hop: { rise: 6, up: 150, landing: { damping: 9, stiffness: 260, mass: 0.7 } },
  glow: { in: 350, out: 750, ground: 0.18, edge: 2 },
  stop: 80,
  lasts: 1300,
} as const;

/** The turn of a Word's card to its Card back: its time, curve and how far off the eye stands. */
export const cardTurn = {
  duration: 350,
  easing: [0.4, 0, 0.2, 1] as Easing,
  perspective: 1400,
} as const;

/** The Card back: the Category's picture, its corner, and a row of its Words. */
export const cardBack = {
  picture: { width: 112, height: 96, radius: 14 },
  wayBack: 14,
  row: { minHeight: 56, paddingVertical: 8, gap: 2 },
} as const;

/** The gap between the big quote marks, the Example and its author's line in the tabbed Word card's «Приклад» (board p1). */
export const exampleMark = { gap: 10 } as const;

/** The Word card's side and bottom padding (the design's 26); the feed's skeleton keeps the same shape. */
export const wordCardSide = 26;

/** The spacing inside an Entry's row in a list, off the 4-pt grid. */
export const entryRow = {
  minHeight: 60,
  /** The design's 4 between the word and its line. */
  lineGap: 4,
  titleGap: 10,
  /** The gap before a Saved row's day chip and the chip itself (board 09): 28 high, radius 8. */
  dayGap: 12,
  day: { height: 28, paddingHorizontal: 10, radius: 8 },
  /** How far the text sits in from the row's hairline (design `SlovoApp`, the Saved list). */
  inset: 4,
  /** The row's opacity while it is pressed. */
  pressedOpacity: 0.6,
} as const;

/**
 * The Word card's small controls: the Category chip's vertical padding and
 * the side of the icon on the «often said» line.
 */
export const wordCardControls = {
  chipPaddingVertical: 7,
  oftenSaidIcon: 16,
} as const;

/**
 * The red card of the Word of the Day in the Feed (XActions a1–a2): its
 * corner, padding, least height and gap between blocks; where the giant
 * letter overhangs the top right corner; the width the shout wraps in, the
 * Mascot's width and the alpha of the Category chip's cream fill.
 */
export const wordHero = {
  radius: 28,
  padding: 22,
  minHeight: 392,
  gap: 12,
  letter: { closed: { right: -30, top: -40 } },
  shoutWidth: 220,
  mascot: 120,
  chipFill: 0.7,
} as const;

/**
 * The panel on top of Entry details (XActions a4): where the giant letter
 * overhangs the top right corner, how far down the right edge the slanted
 * bottom starts (as `wedges.panel` cuts it, so the letter stops there too),
 * the room the slant takes under the text, the gap over the kicker, and the
 * gap between the blocks of the body under the panel.
 */
export const entryPanel = {
  letter: { right: -50, top: -60 },
  /**
   * The same in the files of a Word Font, whose capitals stand taller (.8 em) under a thinner
   * bar: at the board's size and place the top of a «Т», «Г» or «П» lay off the screen and each
   * read as a plain stick (review 29.12). Set at `size`, the letter runs whole from the screen's
   * top to about the line the board's letter stands on.
   */
  letterOfFiles: { right: -24, top: 36, size: 320 },
  cutAt: 0.86,
  paddingBottom: 56,
  kickerGap: 24,
  bodyGap: 14,
  /**
   * How far a tabbed card's tab bar sits lower than the room under it would
   * stand it, into the home indicator's band or the swipe stamp's room
   * (owner 14.11); a docked action row keeps it on its top.
   */
  tabBarDrop: 12,
} as const;

/**
 * The Correction card's padding over its content, off the 4-pt grid (the
 * design's 28; its sides are the Word card's and its bottom is `space[6]`).
 */
export const correctionCardLayout = { paddingTop: 28 } as const;

/**
 * The red bar that strikes a Correction's non-standard form (board XEntry2
 * e6): its thickness, how far it runs past the form on each side and its tilt.
 */
export const correctionStrike = { thickness: 5, overhang: 4, angle: '-4deg' } as const;

/**
 * The mark's wedge at the edge a swiped Entry card leaves (board 04, XSwipe):
 * how far down the card it sits, its padding at the card's edge and inside,
 * the gap to its icon, the width of the light wedge's ink inset, and its icons' sides.
 */
export const swipeEdgeLayout = {
  top: 160,
  paddingVertical: 14,
  paddingEdge: 20,
  paddingInner: 26,
  gap: 10,
  inset: 4,
  check: { width: 24, height: 20 },
  bookmark: { width: 20, height: 22 },
} as const;

/**
 * The stamp on a marked Entry card: it is pressed onto the card's bottom edge
 * at the right, its lower part hanging below the card, so its upper part
 * stays within the card's bottom padding and covers no text; its padding and
 * its border.
 */
/** The room under a card that fills its page for its stamp; see `swipeStampLayout.room`. */
const swipeStampRoom = 40;

export const swipeStampLayout = {
  right: 16,
  bottom: -20,
  paddingVertical: 4,
  paddingHorizontal: 12,
  border: 3,
  /**
   * The room a card that fills its page leaves under it for the
   * stamp: its 20-point hang below the card and the drop of the far end of
   * the longest stamp, «✓ КАЖУ ПРАВИЛЬНО», tilted 6°, about 18 points.
   */
  room: swipeStampRoom,
  /**
   * How high the stamp of a tabbed card that fills its page stands over the
   * frame's foot: clear of the card's tab bar, so it covers no tab name
   * (owner 15.11). The bar's top stands the room under the card, the card's
   * bottom padding and the bar's height above that foot, and the far end of
   * the longest stamp, tilted, drops about 10 points below its box; 86 left
   * it on the tab names (app pass 29.11).
   */
  raised: swipeStampRoom + entryCardFrame.padding.bottom + entryCardFrame.tabBar.height + 10,
  /** The same over a Feed Background, where the bar has neither the card's bottom padding nor its shadow under it. */
  raisedOverPhoto: swipeStampRoom + entryCardFrame.tabBar.height + 10 - entryCardFrame.shadow,
  /** The same while Self-check keeps the card closed, whose reveal button stands under its tab bar. */
  raisedOverReveal:
    swipeStampRoom +
    entryCardFrame.padding.bottom +
    buttonHeight.small +
    entryCardFrame.gap +
    entryCardFrame.tabBar.height +
    10,
  /**
   * How far over its box a raised stamp reaches down to the tab bar and up with
   * its tilt: the 10 points between it and the bar and the near end's rise at
   * 6°, about 10 more. A tabbed card keeps its box and this much empty over the bar.
   */
  coverReach: 20,
} as const;

/** The side of each button of the action row under the Entry card, from the design. */
export const actionButtonSize = 52;

/** The padding of the Word of the day badge. */
export const badgePadding = { horizontal: 10, vertical: 6 } as const;

/**
 * The size an Entry of another kind starts at in Entry details' panel at
 * M, a step of `titleScale` well under the main card's: it grows
 * with the in-app text size, steps down to fit two lines, and at the
 * smallest step takes the lines it needs, so a long Idiom is read whole.
 */
export const panelHeadline = { size: 24, lines: 2 } as const;

/** The tallest an Illustration is drawn, in points. */
export const illustrationHeight = 160;

/** On the SE an Entry card's padding shrinks by 25% (the Lemma's size is in `useLemmaSize`). */
export const compactCardPadding = 0.75;

/** The missing-voice message's widest, and its distance from the screen's edges. */
export const voiceMessage = { maxWidth: 260, margin: 64 } as const;

/**
 * A swiped Entry card: its width until its first layout, a phone's card, and
 * where a marked card flies to, off screen, and where an undone one comes
 * back from (board 04).
 */
export const swipeMarkLayout = { unmeasuredWidth: 360, offScreen: 520 } as const;

/** The type roles only this area's screens set text in (`typeRoles` joins them). */
export const entryTypeRoles = {
  /** `heroWord` whose text grows up to the text cap with the phone's text size. */
  panelHeroWord: role('word', '900', 44, 46, -1.3),
  /** `eyebrow` whose text grows up to the number cap with the phone's text size. */
  wordOfTheDayEyebrow: withTextSize('number', role('word', '700', 12, 14.2, 2, 'uppercase')),
  listWord: withTextSize('number', role('word', '800', 19, 22.4)),
  /** Reading text: an Example. */
  example: role('ui', '400', 19, 27.9),
  /** `toast` whose text grows up to the text cap with the phone's text size. */
  pronunciationToast: role('ui', '600', 15, 20.4),
  /** The mark's label in the wedge at the edge a swiped Entry card leaves (board 04). */
  swipeEdge: role('word', '900', 26, 26, -0.5, 'uppercase'),
  /** The stamp a swipe leaves on a marked Entry card. */
  swipeStamp: role('word', '800', 19, 23.2, 2, 'uppercase'),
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
  /** A word that stands out in `sectionText`, as «цей» on a Card back. */
  sectionTextStrong: role('ui', '700', 15, 22),
  /** A non-standard form a Word card links to a Correction, in italics. */
  oftenSaidForm: role('word', '400', 15, 19.3),
  /** A Synonym Row member's shade note, upright at the right end of its row (XEntry2 e8). */
  shadeNote: role('ui', '500', 15, 19.5),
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
  /** A Tip's title, from 26 on `titleScale` (board XEntry2 e9: line 1.1). */
  tipTitle: withTextSize('still', role('word', '900', 26, 27.2, -0.8)),
  /** A Tip's rule on its card's «Правило» tab (board XEntry2 e9). */
  tipRule: role('ui', '500', 19, 26.6),
  /** The trailing text of a list row, such as when it was saved. */
  rowTrailing: withTextSize('number', role('ui', '700', 12, 12)),
  /** The «Повторити» tag of an Entry due for review. */
  reviewTag: withTextSize('number', role('word', '800', 12, 12, 1, 'uppercase')),
  /** The label over a form of a Correction: «Так часто кажуть», «Українською краще». */
  formLabel: role('ui', '600', 12, 12, 0.5),
  /** A Correction's non-standard form, struck through, from 26 on `titleScale`. */
  nonStandardForm: role('word', '800', 26, 28.17),
  /** A Correction's explanation, also in an expanded Round of the Game Review. */
  explanation: role('ui', '400', 15, 22),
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
  /** The giant letter behind the panel on top of Entry details. */
  panelLetter: role('word', '900', 420, 420),
} as const satisfies Record<string, TypeRoleSpec>;
