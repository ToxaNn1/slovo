import { fill } from '@slovo/contracts';
import type { Edition } from '@slovo/core';
import feedMusic from 'slovo-editions/feed-music';

import { nativeModules } from '@/device/device-native-modules';
import { editionStrings, editionTokenFile } from '@/edition/edition';
import { useEditionInEffect } from '@/edition/remote-switches';
import { useSettings } from '@/settings/settings';

const strings = editionStrings.settings.feedMusic;

/** A Feed Music as the reader picks it: its name, its author's title and name, and its file's asset id. */
export interface FeedMusicChoice {
  readonly id: string;
  readonly name: string;
  readonly credit: string;
  readonly piece: number;
}

/**
 * The Feed Music on offer (CONTEXT.md, Feed Music), in the Edition's order;
 * none while `feedMusic` is off or the installed binary has no audio.
 */
export function feedMusicOptions(edition: Edition): readonly FeedMusicChoice[] {
  if (!edition.isFeatureEnabled('feedMusic') || !nativeModules.has('audio')) return [];
  return (editionTokenFile.feedMusic?.pieces ?? []).flatMap(({ id, title, author }) => {
    const piece = feedMusic[id];
    return piece === undefined
      ? []
      : [
          {
            id,
            name: strings.names[id] ?? id,
            credit: fill(strings.credit, { title, author }),
            piece,
          },
        ];
  });
}

/** The Feed Music in effect among those on offer; none for «Без музики» and an id the Edition has not. */
export function chosenFeedMusic(
  options: readonly FeedMusicChoice[],
  chosen: string,
): FeedMusicChoice | undefined {
  return options.find(({ id }) => id === chosen);
}

/** The «Музика Стрічки» row's value, the name in effect; undefined while there is no music to choose. */
export function feedMusicRowValue(edition: Edition, chosen: string): string | undefined {
  const options = feedMusicOptions(edition);
  if (options.length === 0) return undefined;
  return chosenFeedMusic(options, chosen)?.name ?? strings.none;
}

/** The asset id of the Feed Music the reader picked; none for «Без музики», an id the Edition has not, or while it is off. */
export function useFeedMusicPiece(): number | undefined {
  const chosen = useSettings().current.feedMusic;
  return chosenFeedMusic(feedMusicOptions(useEditionInEffect()), chosen)?.piece;
}
