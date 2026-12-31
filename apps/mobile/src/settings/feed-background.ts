import type { Edition } from '@slovo/core';
import feedBackgrounds from 'slovo-editions/feed-backgrounds';

import { editionStrings, editionTokenFile } from '@/edition/edition';
import { useEditionInEffect } from '@/edition/remote-switches';
import { useSettings } from '@/settings/settings';

const strings = editionStrings.settings.feedBackground;

/** A Feed Background as the reader picks it: its name, its small preview, its author and the photo. */
export interface FeedBackgroundChoice {
  readonly id: string;
  readonly name: string;
  readonly author: string;
  readonly preview: number;
  readonly photo: number;
}

/**
 * The Feed Backgrounds on offer (CONTEXT.md, Feed Background), in the
 * Edition's order; none while `feedBackgrounds` is off.
 */
export function feedBackgroundOptions(edition: Edition): readonly FeedBackgroundChoice[] {
  if (!edition.isFeatureEnabled('feedBackgrounds')) return [];
  return (editionTokenFile.feedBackgrounds ?? []).flatMap(({ id, author }) => {
    const files = feedBackgrounds[id];
    return files === undefined ? [] : [{ id, name: strings.names[id] ?? id, author, ...files }];
  });
}

/** The photo behind the Feed; none for «Без фону», an id the Edition has not, or while they are off. */
export function useFeedPhoto(): number | undefined {
  const { feedBackground } = useSettings().current;
  return feedBackgroundOptions(useEditionInEffect()).find(({ id }) => id === feedBackground)?.photo;
}
