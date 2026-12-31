import type { Edition } from '@slovo/core';
import type { FeedPhoto } from '@slovo/ui';
import feedBackgrounds from 'slovo-editions/feed-backgrounds';

import { editionStrings, editionTokenFile } from '@/edition/edition';
import { useEditionInEffect } from '@/edition/remote-switches';
import { useSettings } from '@/settings/settings';

const strings = editionStrings.settings.feedBackground;

/** A Feed Background as the reader picks it: its name, its small preview, its author, the photo and how bright it gets. */
export interface FeedBackgroundChoice {
  readonly id: string;
  readonly name: string;
  readonly author: string;
  readonly preview: number;
  readonly photo: number;
  readonly brightest: number;
}

/**
 * The Feed Backgrounds on offer (CONTEXT.md, Feed Background), in the
 * Edition's order; none while `feedBackgrounds` is off.
 */
export function feedBackgroundOptions(edition: Edition): readonly FeedBackgroundChoice[] {
  if (!edition.isFeatureEnabled('feedBackgrounds')) return [];
  return (editionTokenFile.feedBackgrounds ?? []).flatMap(({ id, author, brightest }) => {
    const files = feedBackgrounds[id];
    return files === undefined
      ? []
      : [{ id, name: strings.names[id] ?? id, author, brightest, ...files }];
  });
}

/** The Feed Background in effect among those on offer; none for «Без фону» and an id the Edition has not. */
export function chosenFeedBackground(
  options: readonly FeedBackgroundChoice[],
  chosen: string,
): FeedBackgroundChoice | undefined {
  return options.find(({ id }) => id === chosen);
}

/** The «Фон Стрічки» row's value, the name in effect; undefined while there is no photo to choose. */
export function feedBackgroundRowValue(edition: Edition, chosen: string): string | undefined {
  const options = feedBackgroundOptions(edition);
  if (options.length === 0) return undefined;
  return chosenFeedBackground(options, chosen)?.name ?? strings.none;
}

/** The photo behind the Feed; none for «Без фону», an id the Edition has not, or while they are off. */
export function useFeedPhoto(): FeedPhoto | undefined {
  const { feedBackground } = useSettings().current;
  const chosen = chosenFeedBackground(feedBackgroundOptions(useEditionInEffect()), feedBackground);
  return chosen && { source: chosen.photo, brightest: chosen.brightest };
}
