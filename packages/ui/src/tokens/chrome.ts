import { shadowColor, space } from './base';
import { role, withTextSize, type TypeRoleSpec } from './type-role';
import { platformDrawing, softShadow } from './platform';

/** The tokens of the navigation chrome, sheets, toasts and the shared controls. */

/** The tab bar of the design. */
export const tabBar = {
  /** A tab's height above the safe area. */
  height: 56,
  /**
   * How far the tabs reach into the safe area under them: on iOS they sit 12 points lower
   * than the navigator's bar of 49 points put them (owner, 16.11); on Android none.
   */
  homeIndicatorOverlap: platformDrawing().homeIndicatorOverlap,
  /** A tab's icon, square. */
  icon: 24,
  /** Space between a tab's icon and its label. */
  gap: 5,
  /**
   * The red slanted indicator over the active tab, `top` points over the tab: on the bar's top
   * line, as board 06 draws it (its bar's 8 points over the tabs, less 9), so it stays off the
   * list scrolled under the bar.
   */
  indicator: { width: 34, height: 6, top: -1, skewX: '-24deg' },
  /** What a tab's icon and label fade to under the finger: deeper than `pressedFade`, as they are small (owner, 27.12). */
  pressedFade: 0.5,
} as const;

/**
 * The «Нагору» button over a long list: an ink tile like the board's back
 * tile, `right` and `bottom` points from the list's corner (above the tab bar
 * or the home indicator), shown once the list is `showAfter` points down.
 * From more than `jumpAfter` screens down a tap jumps first to `jumpTo`
 * screens from the top, then glides.
 */
export const scrollToTopButton = {
  side: 48,
  radius: 14,
  icon: 20,
  right: 16,
  bottom: 16,
  showAfter: 600,
  jumpAfter: 3,
  jumpTo: 2,
} as const;

/**
 * The room at the foot of a long list with «Нагору» (above the tab bar or the
 * home indicator), so its last row scrolls clear of the button: the button's
 * offset and height and a gap over it.
 */
export const scrollToTopRoom = scrollToTopButton.bottom + scrollToTopButton.side + space[3];

/**
 * The back swipe of a screen beside the tabs: it starts within `edge` points of
 * the left edge, is told from a scroll or a tap after `slack`, and goes back
 * once let go past `distance` points or faster than `velocity` points a second.
 */
export const edgeSwipe = { edge: 24, slack: 10, distance: 80, velocity: 500 } as const;

/** The padding of a label chip, by density. */
export const labelChipPadding = {
  tight: { horizontal: 7, vertical: 3 },
  roomy: { horizontal: 10, vertical: 5 },
} as const;

/** The segmented control's drawing (design `SlovoApp`): a sunken track around its segments. */
export const segmentedDrawing = {
  padding: 4,
  gap: 4,
  radius: 12,
  segmentHeight: 38,
  segmentRadius: 9,
} as const;

/** The toggle's drawing (design `SlovoApp`): a track and the knob that travels inside it. */
export const switchDrawing = {
  width: 54,
  height: 32,
  radius: 10,
  knob: 26,
  knobRadius: 8,
  /** The gap between the knob and the track's edge. */
  inset: 3,
  /** The knob's hard shadow straight below it. */
  knobShadow: { depth: 2, color: 'rgba(20, 12, 10, 0.3)' },
} as const;

/** The chip's drawing (design `SlovoApp`, the Saved tabs): a label with an optional count. */
export const chipDrawing = {
  height: 38,
  paddingHorizontal: 14,
  gap: 6,
  /** How far the count fades beside its label. */
  countOpacity: 0.7,
  /** The chip's scale while it is pressed. */
  pressedScale: 0.95,
  /** How long, in ms, the fill takes to change colour when the chip turns on or off. */
  fillDuration: 200,
} as const;

/**
 * The space over a tab's title, under the status bar: the first screen of
 * every tab (the Games, the Mix, Saved, the Profile) sets the top of its
 * title this far down, as a screen with a `BackHeader` does, so the title
 * stays at one height as the reader moves between the tabs.
 */
export const tabTitleTop = space[2];

/** The Saved screen's header (board 09, screen 72): title, search field and tabs. */
export const savedHeader = {
  /** The gap between the title, the search field and the tabs. */
  gap: 12,
  /** How wide the tab row fades out at its right edge. */
  fade: 28,
} as const;

/** The search field's drawing (design `SlovoApp`): a sunken box, a magnifier and a clear button. */
export const searchFieldDrawing = {
  height: 50,
  radius: 14,
  paddingHorizontal: 14,
  gap: 10,
  icon: 18,
  clear: 28,
  clearRadius: 8,
  clearIcon: 10,
  /** The ink border of the Search screen's field (board 09, screen 78); the link to Search has none. */
  border: 2.5,
  /** The Search screen field's magnifier (board 09, screen 78). */
  fieldIcon: 16,
} as const;

/**
 * A recent query's row of Search (board 09, screen 78): its clock, the space
 * above and below it, and how the rows rise in (`slCasc`), the first 50 ms
 * in, each next 50 ms after the one before.
 */
export const recentQueryDrawing = {
  clock: 14,
  paddingVertical: 6,
  cascade: { variant: 'rise', duration: 300, delay: 50, stagger: 50 },
} as const;

/**
 * How a field of one line shows a text wider than itself while it isn't being
 * typed in: iOS would wrap it to a second, cut line.
 */
export const oneLineBreakMode = 'tail' as const;

/** The text field's drawing (design `XSettings`): its box, and the border a problem draws. */
export const textFieldDrawing = {
  height: 58,
  /** A field of several lines before it grows. */
  tallHeight: 84,
  /** The lines such a field shows before it scrolls inside, so a sheet over the keyboard keeps it in view. */
  tallLines: 4,
  radius: 15,
  border: 2.5,
} as const;

/** The checkbox's and the radio's mark: its side, the checkbox's corner and the outline. */
export const choiceMark = { size: 26, radius: 8, border: 2.5, tick: 16 } as const;

/**
 * «Sign in with Google» in Google's branding rules for the button
 * (https://developers.google.com/identity/branding-guidelines): the fill,
 * stroke and label of its light and dark themes, which follow the Theme, and
 * the side and the four colours of Google's "G" logo, and its label's type:
 * medium weight in the system's sans-serif. Google's, not an Edition's, so no
 * Edition token changes them, and the label is the one text that takes no
 * type role.
 */
export const googleSignInButton = {
  light: { fill: '#FFFFFF', stroke: '#747775', label: '#1F1F1F' },
  dark: { fill: '#131314', stroke: '#8E918F', label: '#E3E3E3' },
  logoSize: 20,
  labelType: { fontSize: 15, fontWeight: '500' },
  logo: { blue: '#4285F4', green: '#34A853', yellow: '#FBBC05', red: '#EA4335' },
} as const;

/** The height of the provider sign-in buttons, Google's and Apple's: drawn to the providers' own button rules, not the shared Button's height. */
export const signInButtonHeight = 50;

/** A toast's corner radius, from the design; layout, not an Edition token. */
export const toastRadius = 6;

/**
 * The plate toast of board 09 (XSaved): an ink plate of `radius` that rises
 * `rise` points as it fades in and hides after `lasts` milliseconds; it sinks
 * back as it fades out in `leaves` milliseconds, then keeps its place for
 * `holds` milliseconds more, so a late tap on its action lands on nothing
 * instead of the row under it. With an action, a `countdown`-high bar along
 * its foot runs down while it stays.
 */
export const plateToast = {
  rise: 30,
  radius: 16,
  lasts: 3200,
  leaves: 400,
  holds: 300,
  countdown: 3,
} as const;

/**
 * The offline plate (board XSettings m6): the Theme's ink plate under the
 * status bar, `below` points under the top inset, `side` from each edge, with
 * `radius` corners and its left edge leaning in by `lean` of its width at the bottom;
 * the no-signal mark of `mark` size and the gap after it, its padding; it
 * drops in from above and hides after `lasts` milliseconds.
 */
export const offlinePlate = {
  below: 6,
  side: 14,
  radius: 14,
  lean: '3%',
  mark: { width: 20, height: 16 },
  gap: 12,
  padding: { across: 16, down: 15 },
  lasts: 3200,
} as const;

/** `elev.toast`: `0 10 30 rgba(0, 0, 0, .4)`. */
export const toastElevation = softShadow({
  depth: 10,
  blur: 30,
  color: shadowColor,
  opacity: 0.4,
});

/**
 * The action row under an Entry card (XActions a1–a3): five raised tiles
 * with an icon over a label, each `height` tall with this `radius`, `gap`
 * between its icon and label, `rowGap` between the tiles and `icon` its
 * icon's side; their edge is shallower than a button's (`edge`, pressed down
 * to the same thin one), and a filed tile's ink face stands on `inverseEdge`.
 * The pennant before the hint line is `pennant` wide and tall, `hintGap` from
 * its text. On a Correction, Idiom, Synonym Row or Tip card (a10) the row is
 * `compact`: icon-only items of that width, height, radius, icon and gap,
 * under a hairline with `paddingTop` above them.
 */
export const actionTile = {
  height: 64,
  radius: 14,
  gap: 6,
  rowGap: 7,
  icon: 22,
  iconStroke: 2,
  edge: { depth: 4, translateY: 3 },
  inverseEdge: 'rgba(0, 0, 0, 0.35)',
  pennant: { width: 8, height: 12 },
  hintGap: 8,
  compact: { width: 46, height: 44, radius: 12, icon: 21, gap: 4, paddingTop: 8 },
} as const;

/**
 * The actions in an Entry card's top-right corner (XSwipeV, XEntry2):
 * outlined tiles `side` square on the card's surface, a `border` of the ink
 * with this `radius`, slanted by `skew` with the icon set upright inside, an
 * `icon` of that side, `gap` between the tiles and `kickerGap` from the
 * kicker beside them. No shadow. `hitSlop` brings each tap target to 44
 * points; `rowHeight` is the kicker row's least height.
 */
export const cornerTile = {
  side: 40,
  radius: 8,
  border: 2,
  skew: '-8deg',
  unskew: '8deg',
  icon: 20,
  gap: 4,
  hitSlop: 2,
  kickerGap: 10,
  /** The least gap between a card's tag and «ПОВТОРЕННЯ»: «ФРАЗЕОЛОГІЗМ» fits beside it on a 393-point phone. */
  tagGap: 6,
  rowHeight: 44,
} as const;

/**
 * A screen's header with a back tile (design `SlovoApp`, Settings): the gap
 * between the back tile and the title, and the room under it.
 */
export const backHeader = {
  gap: 12,
  paddingBottom: 14,
  /** The screen's own action: an ink plate with no edge, a little smaller while pressed (board 08). */
  action: { height: 40, radius: 12, paddingHorizontal: 14, pressedScale: 0.95 },
} as const;

/**
 * The mistake report's comment field: four lines of `fieldText` show inside
 * its padding and its 1-point border before it scrolls. Its letters scale with
 * the text size up to `maxFontScale`, and its cap scales with them, so it
 * shows four lines at every text size.
 */
export const mistakeReportField = {
  lines: 4,
  padding: space[3],
  border: 1,
  maxFontScale: 1.5,
} as const;

/**
 * A bottom sheet: how far down its top edge slants, from the right edge to the
 * left, the height of its rows and of its «Готово» button, from the design, and
 * the one gap of every sheet and dialog: between the title, the content, and
 * each button, which sit pinned to the bottom edge (owner, 29.11).
 */
export const sheetLayout = { slant: 30, rowHeight: 56, gap: space[4] } as const;

/** The round top of an action menu's sheet and its grabber (boards 03 and 04). */
export const sheetGrabber = { top: 10, radius: 28, width: 40, height: 5 } as const;

/** An action menu's sheet (boards 03 and 04): its rows grouped on one plate with hairlines between them. */
export const actionMenu = {
  group: { radius: 18 },
  row: { minHeight: 54, paddingHorizontal: 16, paddingVertical: 8, gap: 14, icon: 22, hintGap: 2 },
  cancel: { minHeight: 44 },
} as const;

/**
 * An Entry's «⋯» sheet (redesign of 27.12, board 01A): the gap between its
 * blocks and the room over its heading past the sheet's own, its rows, lower
 * on a compact phone, the line between them, and «Скасувати». The sheet's
 * sides are `compactOut` nearer the edges on a compact phone.
 */
export const entryMenu = {
  gap: 14,
  headingTop: 2,
  compactOut: 4,
  row: { minHeight: 58, compactMinHeight: 52, line: 1 },
  cancel: { minHeight: 46 },
} as const;

/**
 * The «Не знаю» / «Знаю» switch of an Entry's «⋯» sheet (board 01A): a track
 * with two halves, the chosen one on a raised plate with a red tick, and with
 * none chosen a slanted divider between them. The plate moves over in
 * `slide`; the tick, and the first plate, come in `appear` milliseconds.
 */
export const markSwitch = {
  padding: 4,
  radius: 18,
  half: { minHeight: 52, radius: 14, border: 2.5, padding: 6 },
  tick: { size: 20, stroke: 3.4, gap: 8 },
  divider: { width: 2, height: 26, skew: '-12deg' },
  slide: { duration: 220, easing: [0.4, 0, 0.2, 1] },
  appear: 120,
  /** How long the sheet stays after a new mark, in milliseconds, so the plate is seen to arrive. */
  hold: 300,
} as const;

/**
 * The undo toast: where it starts, in widths of the window, and how far it
 * leans; its red mark; its undo button, from the design, whose tap area is
 * taller. It fades out in place over `leaves` milliseconds once its time is
 * up; one with an undo holds its place `holds` milliseconds more, its undo
 * live, so a late tap undoes rather than lands on the row under it.
 */
export const undoToast = {
  start: { across: -1.2, lean: -12 },
  mark: { width: 12, height: 22 },
  undoHeight: 38,
  leaves: 400,
  holds: 300,
} as const;

/** The Search button's size, the Stats pill's height beside it. */
export const searchButtonSize = 40;

/** The width of each swipe action of a swipeable row, from the design. */
export const swipeActionWidth = 96;

/** How far above its place a falling mark starts, as a share of the font size. */
export const fallingMarkHeight = 0.4;

/**
 * A page turn of the vertical pager: how far, as a share of the page, a slow
 * drag must go, and how fast, in points per second, a flick turns the page
 * whatever its length.
 */
export const pageTurn = { distance: 0.2, velocity: 500 } as const;

/** The type roles only this area's screens set text in (`typeRoles` joins them). */
export const chromeTypeRoles = {
  /** `sub` whose text grows up to the number cap with the phone's text size. */
  dialogSub: withTextSize('number', role('ui', '500', 15, 21)),
  /**
   * A tab's label under its icon, at one size whatever the phone's text size,
   * as iOS draws its own tab bars: grown, «Збережене» alone drew smaller than
   * the other labels to fit its tab (app pass 06.12).
   */
  tabLabel: withTextSize('fixed', role('ui', '600', 12, 12)),
  /** The rotated black title of a bottom sheet. */
  sheetTitle: withTextSize('number', role('word', '900', 19, 23, 0.5, 'uppercase')),
  /** The heading of an Entry's «⋯» menu: the Entry (board 01A). */
  entryMenuHeading: role('word', '900', 21, 23.1),
  /** A half of the mark switch of an Entry's «⋯» menu, such as «Знаю» (board 01A). */
  menuMark: role('word', '800', 14, 16.8),
  /** A row of an Entry's «⋯» menu, such as «Поділитися» (board 01A). */
  menuRow: role('ui', '600', 16, 19.2),
  /** A row of the «Не показувати» menu (board 03). */
  hideRow: role('ui', '600', 15, 18),
  /** «Скасувати» under an action menu, plain grey text (boards 03 and 04). */
  menuCancel: role('ui', '600', 16, 19.2),
  /** The heading of an action menu, «НЕ ПОКАЗУВАТИ» (board 03). */
  menuHeading: role('word', '800', 19, 22.8),
  /** The label of a toast's button. */
  toastAction: withTextSize('number', role('word', '800', 12, 12, 0, 'uppercase')),
  /** A meaning on its option of Yesterday's quiz (board f5). */
  yesterdayOption: role('ui', '600', 15, 19),
  /** The mark of a meaning on the Due Quiz sheet, «А», «Б», «В» (board 09). */
  dueQuizMark: role('word', '900', 15, 15),
  /** A recent query of Search. */
  recentQuery: role('ui', '600', 15, 17.8),
  /** The text button that clears the recent queries of Search, smaller than the label beside it (board 09). */
  recentClear: role('ui', '600', 15, 18.2),
  /** What the reader types in the Search field (board 09, screen 78). */
  searchText: role('ui', '600', 15, 18.8),
  /** «Скасувати» beside the Search field, which closes Search (board 09, screen 78). */
  searchCancel: role('ui', '600', 15, 18),
  /** A segment's label in a segmented control. */
  segment: withTextSize('number', role('ui', '700', 15, 18.5)),
  /** An empty state's title. */
  emptyTitle: withTextSize('number', role('word', '900', 19, 21.6)),
  /** An empty state's line of muted text under its title. */
  emptyText: role('ui', '400', 15, 22),
  /** A chip's label: a Category of the Mix, a tab of the Saved screen. */
  chipLabel: withTextSize('number', role('ui', '700', 15, 18.2)),
  /** The count beside a chip's label. */
  chipCount: withTextSize('number', role('ui', '600', 12, 14)),
  /** The name of the screen before, beside the back tile that returns to it. */
  backLink: withTextSize('number', role('ui', '500', 15, 18.2)),
  /** The label of an action a list row's swipe shows. */
  swipeAction: withTextSize('number', role('ui', '700', 15, 18.2)),
  /** The number between a stepper's − and + (board 11, 90). */
  stepperValue: withTextSize('number', role('word', '900', 64, 80, -2)),
  /** The − or + on a stepper's tile. */
  stepperGlyph: withTextSize('number', role('word', '900', 26, 26)),
  /** The label under the icon of a tile of an Entry's action row, «Улюблене». */
  actionLabel: role('ui', '600', 12, 12),
} as const satisfies Record<string, TypeRoleSpec>;

/**
 * The hint at the bottom of a box that scrolls inside itself while more of
 * it lies below: the box's own colour fading in over `fade` points, with a
 * down arrow `arrow` points big over it, and how far from the end it still
 * counts as more (app pass 06.12: on iPhone SE a list showed two of its
 * five rows and gave no sign it scrolled). Over a Feed Background the fade
 * reaches `photoReach` points past the box's sides, beyond the page's.
 */
export const scrollMoreHint = { fade: 36, arrow: 14, slack: 2, photoReach: 48 } as const;
