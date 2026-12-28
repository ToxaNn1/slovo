import type { BadgeState } from '@slovo/core';
import { BadgeSheet, BadgeStamp, fill, useEdition, useInterfaceSounds } from '@slovo/ui';
import { useState, type ReactNode } from 'react';

import { useComposition } from '../composition';
import { edition, editionStrings } from '../edition/edition';
import { useEditionInEffect } from '../edition/remote-switches';
import { MascotAs } from '../mascot-as';
import { dayText } from './day-text';

const strings = editionStrings.settings.badges;

/** The family of a Badge. */
const familyOf = ({ family }: BadgeState) => edition.badgeFamilies.find(({ id }) => id === family);

/** The shape of a Badge's family. */
const shapeOf = (badge: BadgeState) => familyOf(badge)?.shape ?? 'circle';

/** What a Badge's condition asks, in the Edition's short words. */
export const conditionOf = ({ id }: BadgeState) =>
  edition.badges.find((badge) => badge.id === id)?.conditionText ?? '';

/** The progress forms of an unearned Badge's condition; none for a condition of one first time. */
function progressForms({ condition }: BadgeState) {
  switch (condition.kind) {
    case 'streak':
    case 'dailyCrosswordRun':
      return strings.progress.days;
    case 'confirmedEntries':
      return strings.progress.entries;
    case 'rightAnswers':
    case 'rightRun':
      return strings.progress.rightAnswers;
    case 'level':
      return strings.progress.level;
    case 'gameWin':
    case 'rightOnRarity':
    case 'flawlessGame':
      return undefined;
  }
}

/** A Badge of the Badges screen: `waits` while an easier one of the same count is not earned. */
export type ListedBadge = BadgeState & { readonly waits: boolean };

/**
 * The Badges of a count, such as the Streak's days, come one after another
 * (`Uall`): the next one shows its progress and the harder ones stay locked.
 */
export const listedBadges = (badges: readonly BadgeState[]): readonly ListedBadge[] =>
  badges.map((badge) => ({
    ...badge,
    waits:
      !badge.earned &&
      badges.some(
        (other) =>
          !other.earned &&
          other.family === badge.family &&
          other.condition.kind === badge.condition.kind &&
          other.progress.target < badge.progress.target,
      ),
  }));

/**
 * What the Badges screen says under a Badge's name and to VoiceOver: the day
 * it was earned («13 жовтня»), how far its condition has come («12 з 30»), or
 * «Закрита» while not started or waiting; and the sheet's line, which keeps
 * the date («Отримано 13 жовтня») and the exact progress («Ще ні · 23 з 30
 * днів», or «Ще не отримано» for a condition of one first time).
 */
export function useBadgeStatus() {
  const { count } = useEdition();
  return {
    statusOf: (badge: ListedBadge) => {
      if (badge.earned) return dayText(badge.date);
      const { current, target } = badge.progress;
      return badge.waits || current === 0
        ? strings.cardLocked
        : fill(strings.cardProgress, { current: String(current), target: String(target) });
    },
    /** The sheet's line: the date, or «Ще ні · 1 з 3 днів» while not earned. */
    sheetStatusOf: (badge: BadgeState) => {
      if (badge.earned) return fill(strings.earned, { date: dayText(badge.date) });
      const progress = progressOf(badge);
      return progress === undefined ? strings.notYet : fill(strings.sheet.notYet, { progress });
    },
    /** How far a Badge not earned has come, «12 з 30 днів»; none for a condition of one first time. */
    progressOf,
  };

  function progressOf(badge: BadgeState & { earned: false }) {
    const forms = progressForms(badge);
    if (forms === undefined) return undefined;
    const { current, target } = badge.progress;
    return fill(count(forms, target), { current: String(current) });
  }
}

/** What a screen of Badges opens at a tap: the sheet, or the stamp of an earned one. */
type Opened =
  | { readonly kind: 'sheet'; readonly badge: BadgeState }
  | { readonly kind: 'stamp'; readonly badge: BadgeState & { earned: true } };

/**
 * A tap on a Badge's mark, for the screens that show the Badges (decision 5). An earned Badge with no `badge-opened` record yet is stamped on
 * red with the shout, and taking the stamp writes that record, which ends its
 * «НОВА» mark on every device. Every other Badge opens its sheet
 * (`XSaved` p3/p4) behind the `badgeSheet` switch; with it off, only an
 * earned Badge answers, stamped. Draw `opening` on the screen.
 */
export function useBadgeOpening(): {
  onPress: (badge: BadgeState) => void;
  opening: ReactNode;
} {
  const badges = useComposition().badges;
  const sounds = useInterfaceSounds();
  const sheetShown = useEditionInEffect().isFeatureEnabled('badgeSheet');
  const { sheetStatusOf } = useBadgeStatus();
  const [opened, setOpened] = useState<Opened | undefined>(undefined);
  /** The Badge of the sheet, kept while the sheet slides away. */
  const [sheeted, setSheeted] = useState<BadgeState | undefined>(undefined);
  const close = () => {
    setOpened(undefined);
  };
  const take = (badge: BadgeState) => {
    close();
    void badges.open(badge.id).catch(() => undefined);
  };

  const onPress = (badge: BadgeState) => {
    if (badge.earned && (badge.isNew || !sheetShown)) {
      setOpened({ kind: 'stamp', badge });
      if (badge.isNew) sounds.play('shout');
    } else if (sheetShown) {
      setOpened({ kind: 'sheet', badge });
      setSheeted(badge);
    }
  };

  const family = sheeted === undefined ? undefined : familyOf(sheeted);
  const stamp = editionStrings.settings.profile.badgeStamp;
  const opening = (
    <>
      <BadgeSheet
        visible={opened?.kind === 'sheet'}
        badge={
          sheeted === undefined
            ? undefined
            : {
                ...sheeted,
                shape: family?.shape ?? 'circle',
                tone: family?.tone ?? 'ink',
                condition: conditionOf(sheeted),
                status: sheetStatusOf(sheeted),
              }
        }
        kicker={strings.sheet.kicker}
        doneLabel={strings.sheet.done}
        onClose={close}
      />
      {opened?.kind === 'stamp' && (
        <BadgeStamp
          shape={shapeOf(opened.badge)}
          symbol={opened.badge.symbol}
          name={opened.badge.name}
          kicker={stamp.kicker}
          line={stamp.line}
          ribbon={stamp.ribbon}
          doneLabel={stamp.done}
          mascot={(width) => <MascotAs state="celebrates" ground="accent" width={width} />}
          isNew={opened.badge.isNew}
          onClose={() => {
            take(opened.badge);
          }}
        />
      )}
    </>
  );
  return { onPress, opening };
}
