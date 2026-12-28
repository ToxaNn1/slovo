import type { MascotMoment, MascotState } from '@slovo/contracts';
import type { BadgeState } from '@slovo/core';
import {
  BadgeStamp,
  BadgeToast,
  fill,
  Mascot,
  NewLevelScreen,
  useHaptics,
  useRouteOnScreen,
  useSheetOnScreen,
} from '@slovo/ui';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useComposition } from '../composition';
import { editionStrings, edition as shippedEdition } from '../edition/edition';
import { useEditionInEffect } from '../edition/remote-switches';
import { useAnswerBannerShown, useGameInPlay } from '../game/game';
import { MascotAs } from '../mascot-as';
import { useShown } from '../shown-in-effect';

const newLevelStrings = editionStrings.settings.profile.newLevel;
const stampStrings = editionStrings.settings.profile.badgeStamp;

/** A Daily Goal met told, `told` telling one apart from the one before. */
interface Moment {
  readonly state: MascotMoment;
  readonly told: number;
}

/** A new Level reached; `toasted` once its toast has shown in a Game. */
interface Reached {
  readonly level: number;
  readonly name: string;
  readonly toasted: boolean;
}

/**
 * A Badge just earned: `inGame` on a Game's route, toasted while the Game is
 * in play and stamped once it is not, so no toast covers the «ФІНІШ» poster
 * (owner decision 08.12); toasted on the Daily Crossword, or stamped bare
 * there with the `crosswordBadgeStamp` switch on (board 08.2); stamped
 * elsewhere.
 */
type Earned =
  | { readonly kind: 'inGame'; readonly badge: BadgeState }
  | { readonly kind: 'toast'; readonly badge: BadgeState }
  | { readonly kind: 'stamp'; readonly badge: BadgeState }
  | { readonly kind: 'crosswordStamp'; readonly badge: BadgeState };

/** A route of a Game, those started from a list among them, where a Badge earned toasts so the Game goes on. */
const inGame = (route: string | undefined) =>
  route === '/game' ||
  route === '/saved/play' ||
  route === '/saved/flashcards' ||
  route?.startsWith('/game/') === true;

/** The route of the Daily Crossword, where a Badge of its solves in a row is stamped. */
const CROSSWORD_ROUTE = '/game/crossword';

/**
 * The route of Settings › Перерва, where the Mascot never shows (owner check
 * 23.11): a Daily Goal celebration waits until it closes.
 */
const STREAK_BREAK_ROUTE = '/settings/streak-break';

/** How long a celebration keeps the Mascot on screen. */
export const CELEBRATION_MS = 4000;

/**
 * How long a Game's «ФІНІШ» poster stands alone before a Badge earned in the
 * Game is stamped over it: its entrance and a short beat (owner decision
 * 08.12), short enough that the stamp lands before the reader reaches for
 * «До ігор» and never takes that tap (QA 10.12).
 */
export const POSTER_BEAT_MS = 600;

/**
 * How long the screen is clear of sheets and of the celebration before, until
 * a new Level screen or a stamp opens. iOS refuses a Modal asked for while
 * another one leaves, and the sheet of the answer that earned a new Level
 * comes a moment after the Level.
 */
export const CLEAR_SCREEN_MS = 500;

/** The state the Mascot is drawn in at each moment it shows in. */
const stateAt: Readonly<Record<MascotMoment, MascotState>> = {
  newLevel: 'celebrates',
  dailyGoal: 'celebrates',
  gameRight: 'happy',
  gameWrong: 'cringes',
  empty: 'sleeps',
};

/**
 * The Mascot at the moment `state` with the Edition's line for it; nothing
 * while its Feature Switch is off in effect (`DecorInEffect`). `width` sets a
 * smaller figure, such as the Round head's; `onPanel` draws it for a red ground,
 * `plate` sets its line on a plate for a Mascot over any screen.
 */
function MascotIn({
  state,
  onPanel = false,
  plate = false,
  width,
}: {
  state: MascotMoment;
  width?: number;
} & ({ onPanel?: boolean; plate?: false } | { plate: true; onPanel?: false })) {
  const edition = useEditionInEffect();
  return (
    <Mascot
      state={stateAt[state]}
      line={edition.mascot[state]}
      {...(plate ? { plate } : { onPanel })}
      testID={`mascot-${state}`}
      {...(width === undefined ? {} : { width })}
    />
  );
}

/**
 * The Mascot's celebrations: the Daily Goal met shows it for a while over the
 * bottom of the screen, only while the Feed's goal-reached card is off in
 * effect: the card holds the Mascot otherwise. It takes no touch and VoiceOver
 * skips it, so it never interrupts the Feed. A new Level shows the new Level
 * screen, until the reader closes it; met while a Game is in play, it toasts
 * and its screen waits for the Game's «ФІНІШ». Nothing while the reader hides the
 * counters («Без лічильників», ADR 0066), nor later for what was met then. A
 * Badge earned shows its ink toast during a Game and its stamp anywhere else
 * (board 10.7), a toast met in play waiting for the «ФІНІШ» as its stamp
 * (owner decision 08.12); the stamp's «ГОТОВО» opens the Badge, which ends its «НОВА»
 * mark. Badges earned at once show in turn; a celebration met under a screen,
 * a stamp or a toast, or while Settings › Перерва is on screen, waits for it
 * to close and then has its while. The new Level screen and a stamp wait for
 * every bottom sheet to be off the screen, such as the «⋯» sheet whose mark
 * earned them: iOS refuses a Modal over another one for good, and the queue
 * would wait for its «ГОТОВО» for ever.
 */
export function MascotCelebrations() {
  const { xpLog, badges } = useComposition();
  const { celebrations } = useShown();
  const edition = useEditionInEffect();
  const [shown, setShown] = useState<Moment | undefined>(undefined);
  const [reached, setReached] = useState<Reached | undefined>(undefined);
  const playing = useGameInPlay();
  // One action can earn several Badges at once: each shows in turn.
  const [earned, setEarned] = useState<readonly Earned[]>([]);
  const route = useRouteOnScreen();
  const haptics = useHaptics();
  // A new Level and a Badge are told with a success haptic (app pass 07.12).
  const celebrated = useEffectEvent(() => {
    haptics.success();
  });
  // What is met while the counters are hidden is never shown later (ADR 0066).
  const celebrates = useEffectEvent(() => celebrations);
  const goalCardOn = useEffectEvent(() => edition.isFeatureEnabled('goalReachedCard'));
  /**
   * How a Badge just earned shows: in a Game or stamped; a Badge of Daily
   * Crosswords in a row earned on the crossword's screen gets board 08's stamp.
   */
  const badgeShownAs = useEffectEvent((badge: BadgeState): Earned['kind'] => {
    if (
      route === CROSSWORD_ROUTE &&
      badge.condition.kind === 'dailyCrosswordRun' &&
      edition.isFeatureEnabled('crosswordBadgeStamp')
    )
      return 'crosswordStamp';
    if (route === CROSSWORD_ROUTE) return 'toast';
    return inGame(route) ? 'inGame' : 'stamp';
  });
  useEffect(() => {
    let told = 0;
    const celebrate = (state: MascotMoment) => {
      told += 1;
      if (celebrates()) setShown({ state, told });
    };
    const stops = [
      xpLog.onLevelReached(({ level, name }) => {
        if (!celebrates()) return;
        celebrated();
        setReached({ level, name, toasted: false });
      }),
      xpLog.subscribeGoalMet(() => {
        if (!goalCardOn()) celebrate('dailyGoal');
      }),
      badges.onEarned((badge) => {
        if (!celebrates()) return;
        celebrated();
        const shownAs: Earned = { kind: badgeShownAs(badge), badge };
        setEarned((queue) => [...queue, shownAs]);
      }),
    ];
    return () => {
      for (const stop of stops) stop();
    };
  }, [xpLog, badges]);
  const earnedBadge = earned[0];
  // A Badge of a Game toasts only while the Game is in play; past it, the
  // toast would cover the poster's «ФІНІШ», so it is stamped there instead.
  const posterSeen = usePastPlayFor(playing, POSTER_BEAT_MS);
  const shownAs =
    earnedBadge?.kind === 'inGame' ? inGameShown(playing, posterSeen) : earnedBadge?.kind;
  const levelToasts = reached !== undefined && playing && !reached.toasted;
  const levelDue = reached !== undefined && !playing;
  const stampDue = shownAs === 'stamp' || shownAs === 'crosswordStamp';
  /** The celebration whose turn as a Modal is next; none while a toast has it, or the counters are hidden. */
  const modalNext = () => {
    if (!celebrations || levelToasts) return undefined;
    if (levelDue) return `level-${String(reached.level)}`;
    // The poster's beat and the clear screen's run at once, so the stamp comes no later.
    return stampDue || shownAs === 'waits' ? earnedBadge?.badge.id : undefined;
  };
  const modalOpen = useModalTurn(modalNext(), { shown: levelDue || stampDue });
  const next = () => {
    setEarned((queue) => queue.slice(1));
  };
  /** «ГОТОВО» of a Badge's stamp opens the Badge, and the next one waits for the stamp to be gone. */
  const stampClosed = (badge: BadgeState) => {
    next();
    void badges.open(badge.id).catch(() => undefined);
  };
  if (!celebrations) return null;
  // A new Level met in play toasts, so the Game and its timer go on; its
  // screen waits for the «ФІНІШ» (app pass 07.12, A-23).
  if (levelToasts)
    return (
      <GameLevelToast
        key={reached.level}
        level={reached.level}
        title={fill(newLevelStrings.title, { level: String(reached.level), name: reached.name })}
        line={edition.mascot.newLevel}
        onGone={() => {
          setReached((now) => now && { ...now, toasted: true });
        }}
      />
    );
  if (levelDue) {
    if (!modalOpen) return null;
    return (
      <NewLevelScreen
        level={reached.level}
        kicker={newLevelStrings.kicker}
        title={fill(newLevelStrings.title, { level: String(reached.level), name: reached.name })}
        line={edition.mascot.newLevel}
        doneLabel={newLevelStrings.done}
        mascot={(width) => <MascotAs state={stateAt.newLevel} onPanel width={width} />}
        onClose={() => {
          setReached(undefined);
        }}
      />
    );
  }
  // The poster stands alone for its beat before the stamp comes over it.
  if (shownAs === 'waits') return null;
  if (stampDue && !modalOpen) return null;
  if (earnedBadge !== undefined && shownAs === 'stamp') {
    const { badge } = earnedBadge;
    return (
      // A Badge of its own, so the next one in turn comes down with its own stamp.
      <BadgeStamp
        key={badge.id}
        shape={familyOf(badge)?.shape ?? 'circle'}
        symbol={badge.symbol}
        name={badge.name}
        kicker={stampStrings.kicker}
        line={stampStrings.line}
        ribbon={stampStrings.ribbon}
        doneLabel={stampStrings.done}
        mascot={(width) => <MascotAs state="celebrates" onPanel width={width} />}
        isNew
        onClose={() => {
          stampClosed(badge);
        }}
      />
    );
  }
  if (earnedBadge?.kind === 'crosswordStamp') {
    const { badge } = earnedBadge;
    return (
      <BadgeStamp
        key={badge.id}
        shape={familyOf(badge)?.shape ?? 'circle'}
        symbol={badge.symbol}
        name={badge.name}
        kicker={stampKickerOf(badge)}
        line={stampStrings.line}
        doneLabel={stampStrings.done}
        isNew
        onClose={() => {
          stampClosed(badge);
        }}
      />
    );
  }
  if (earnedBadge !== undefined && shownAs === 'toast')
    return <GameBadgeToast key={earnedBadge.badge.id} badge={earnedBadge.badge} onGone={next} />;
  if (shown === undefined || route === STREAK_BREAK_ROUTE) return null;
  return (
    <CelebrationMoment
      key={shown.told}
      state={shown.state}
      onGone={() => {
        setShown(undefined);
      }}
    />
  );
}

/**
 * A Daily Goal celebration: it shows for a while from
 * when it comes on screen, after the screen or stamp that covered it closes,
 * then calls `onGone`.
 */
function CelebrationMoment({ state, onGone }: { state: MascotMoment; onGone: () => void }) {
  const gone = useEffectEvent(onGone);
  useEffect(() => {
    const timer = setTimeout(gone, CELEBRATION_MS);
    return () => {
      clearTimeout(timer);
    };
  }, []);
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.celebration}
    >
      {/* The line floats over any screen, so it stands on a plate (owner bug 07.11). */}
      <MascotIn state={state} plate />
    </View>
  );
}

/**
 * The toast of a Badge earned in a Game: it waits while the answer banner
 * shows, so it never hides the banner's verdict (owner check 15.11, item 25),
 * then shows for a while and calls `onGone`.
 */
function GameBadgeToast({ badge, onGone }: { badge: BadgeState; onGone: () => void }) {
  const bannerShown = useToastWhile(onGone);
  if (bannerShown) return null;
  const family = familyOf(badge);
  return (
    <BadgeToast
      shape={family?.shape ?? 'circle'}
      tone={family?.tone ?? 'ink'}
      symbol={badge.symbol}
      name={badge.name}
      line={stampStrings.line}
    />
  );
}

/**
 * The toast of a new Level met in a Game, drawn as a Badge's toast with the
 * Level's number on a red circle: it waits while the answer banner shows,
 * then shows for a while and calls `onGone`.
 */
function GameLevelToast({
  level,
  title,
  line,
  onGone,
}: {
  level: number;
  title: string;
  line: string;
  onGone: () => void;
}) {
  const bannerShown = useToastWhile(onGone);
  if (bannerShown) return null;
  return (
    <BadgeToast
      shape="circle"
      tone="red"
      symbol={String(level)}
      name={title}
      line={line}
      testID="level-toast"
    />
  );
}

/**
 * A Game's toast while: it waits while the answer banner shows and calls
 * `onGone` once it has been on screen `CELEBRATION_MS` in all, so quick
 * answers between banners never bring it back Round after Round (app pass
 * 08.12). Whether the banner shows now, when the toast hides.
 */
function useToastWhile(onGone: () => void): boolean {
  const bannerShown = useAnswerBannerShown();
  const gone = useEffectEvent(onGone);
  // What is left of the while, less each stretch the toast has shown.
  const left = useRef(CELEBRATION_MS);
  useEffect(() => {
    if (bannerShown) return;
    const shownAt = Date.now();
    const timer = setTimeout(gone, left.current);
    return () => {
      clearTimeout(timer);
      left.current = Math.max(0, left.current - (Date.now() - shownAt));
    };
  }, [bannerShown]);
  return bannerShown;
}

/**
 * Whether the `celebration` that is next as a Modal may be open: once the
 * screen has been clear of bottom sheets for `CLEAR_SCREEN_MS`, and then until
 * another one is next, whatever opens meanwhile. One not `shown` yet waits for
 * its own moment, and gives its turn back to a sheet.
 */
function useModalTurn(
  celebration: string | undefined,
  { shown }: { readonly shown: boolean },
): boolean {
  const sheetOnScreen = useSheetOnScreen();
  const [turnOf, setTurnOf] = useState<string | undefined>(undefined);
  if (turnOf !== undefined && (turnOf !== celebration || (!shown && sheetOnScreen)))
    setTurnOf(undefined);
  const waits = celebration !== undefined && celebration !== turnOf && !sheetOnScreen;
  useEffect(() => {
    if (!waits) return;
    const timer = setTimeout(() => {
      setTurnOf(celebration);
    }, CLEAR_SCREEN_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [waits, celebration]);
  return celebration !== undefined && celebration === turnOf;
}

/** How a Badge earned in a Game shows now: toasted in play, stamped once the poster has had its beat. */
function inGameShown(playing: boolean, posterSeen: boolean): 'toast' | 'stamp' | 'waits' {
  if (playing) return 'toast';
  return posterSeen ? 'stamp' : 'waits';
}

/** Whether no Game has been in play for `ms` now; true from the start when none is. */
function usePastPlayFor(playing: boolean, ms: number): boolean {
  const [past, setPast] = useState(!playing);
  if (playing && past) setPast(false);
  useEffect(() => {
    if (playing) return;
    const timer = setTimeout(() => {
      setPast(true);
    }, ms);
    return () => {
      clearTimeout(timer);
    };
  }, [playing, ms]);
  return past;
}

/** The family of a Badge, from the shipped Edition. */
const familyOf = ({ family }: BadgeState) =>
  shippedEdition.badgeFamilies.find(({ id }) => id === family);

/** The Badge's stamp kicker in the shipped Edition, e.g. «7 ПОСПІЛЬ»; none when it has none. */
const stampKickerOf = ({ id }: BadgeState) =>
  shippedEdition.badges.find((badge) => badge.id === id)?.stampKicker;

const styles = StyleSheet.create({
  celebration: { position: 'absolute', left: 0, right: 0, bottom: 0 },
});
