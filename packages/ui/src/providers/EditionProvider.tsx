import {
  fill,
  pluralCount,
  pluralForm,
  type Badge,
  type BadgeFamily,
  type BadgeShape,
  type EditionStrings,
  type MixPlace,
  type Plural,
} from '@slovo/contracts';
import type { Edition } from '@slovo/core';
import { createContext, useContext, useMemo, type ComponentType, type ReactNode } from 'react';
import type { ImageSourcePropType } from 'react-native';

/** What the components below take from the Edition: its words and its voice. */
export interface EditionPresentation {
  /** The Edition's UI strings. */
  readonly strings: EditionStrings;
  /** Where the texts that send the reader to their Mix send them, by the mixTab switch in effect (CONTEXT.md, Mix). */
  readonly mixPlace: MixPlace;
  /**
   * The props that make VoiceOver read in the Edition's language (BCP 47).
   * Spread them on every element it reads.
   */
  readonly voice: { readonly accessibilityLanguage: string };
  /** A count in the plural form the Edition's language takes for it, e.g. «17 записів». */
  readonly count: (forms: Plural, count: number) => string;
  /** The plural form for a count, its `{count}` unfilled, for a number drawn apart from its words. */
  readonly form: (forms: Plural, count: number) => string;
  /** The id of the Edition's Badge with this symbol in a family of this shape, which names its drawing. */
  readonly badgeIdOf: (shape: BadgeShape, symbol: string) => string | undefined;
  /** The Pronunciation button for a Lemma; a Word card has none without it. */
  readonly Pronunciation: ComponentType<{ lemma: string; entryId: string }> | undefined;
  /**
   * The hook that gives a Word's Illustration by its Word id, from the media
   * the shell connects (ADR 0099): none while the device has no file for it,
   * and the image once the file arrives.
   */
  readonly useIllustration: (wordId: string) => ImageSourcePropType | undefined;
}

/** No Illustrations, for an Edition that brings none. */
const noIllustration = (_wordId: string): ImageSourcePropType | undefined => undefined;

/** No Badges, for an Edition given without them. */
const noBadges: { readonly badges: readonly Badge[]; readonly families: readonly BadgeFamily[] } = {
  badges: [],
  families: [],
};

const EditionContext = createContext<EditionPresentation | undefined>(undefined);

/**
 * Gives every component below the Edition's strings and language, and the
 * Pronunciation button the shell connects to the device's voice, and the
 * hook that gives each Word's Illustration from the media (ADR 0099). Category
 * names come with the cards, from the Language Pack.
 */
export function EditionProvider({
  edition,
  strings,
  mixPlace = 'tab',
  pronunciation,
  useIllustration = noIllustration,
  children,
}: {
  edition: Pick<Edition, 'locale'> & Partial<Pick<Edition, 'badges' | 'badgeFamilies'>>;
  strings: EditionStrings;
  /** Where the Mix is; the tab «Теми» unless the shell says otherwise. */
  mixPlace?: MixPlace;
  pronunciation?: ComponentType<{ lemma: string; entryId: string }>;
  useIllustration?: (wordId: string) => ImageSourcePropType | undefined;
  children: ReactNode;
}) {
  const { badges = noBadges.badges, badgeFamilies = noBadges.families } = edition;
  const value = useMemo(
    (): EditionPresentation => ({
      strings,
      mixPlace,
      voice: { accessibilityLanguage: edition.locale },
      count: pluralCount(edition.locale),
      form: pluralForm(edition.locale),
      badgeIdOf: (shape, symbol) =>
        badges.find(
          (badge) =>
            badge.symbol === symbol &&
            badgeFamilies.some(({ id, shape: drawn }) => id === badge.family && drawn === shape),
        )?.id,
      Pronunciation: pronunciation,
      useIllustration,
    }),
    [edition.locale, badges, badgeFamilies, strings, mixPlace, pronunciation, useIllustration],
  );
  return <EditionContext value={value}>{children}</EditionContext>;
}

/** The Edition in effect. The Core has no strings of its own, so it needs a provider. */
export function useEdition(): EditionPresentation {
  const edition = useContext(EditionContext);
  if (edition === undefined) throw new Error('useEdition needs an EditionProvider above it');
  return edition;
}

export { fill };
