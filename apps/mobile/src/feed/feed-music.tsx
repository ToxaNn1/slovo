import { FeedMusicButton } from '@slovo/ui';
import { useEffect, useSyncExternalStore } from 'react';

import { editionStrings } from '@/edition/edition';
import { useFeedMusicPiece } from '@/settings/feed-music';
import { feedMusicPlayer } from '@/sounds/interface-sounds';

const { mute, unmute } = editionStrings.settings.feedMusic;

/** Whether the reader silenced the music from a Feed; kept until the app starts again. */
let muted = false;
const listeners = new Set<() => void>();

function setMuted(next: boolean) {
  muted = next;
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Plays a piece while `wanted`, as a Feed or the «Музика Стрічки» screen is in sight; no piece, no music. */
export function useMusicWhile(piece: number | undefined, wanted: boolean) {
  const heard = wanted ? piece : undefined;
  useEffect(() => (heard === undefined ? undefined : feedMusicPlayer.hold(heard)), [heard]);
}

/** Lets the music be heard again, as the reader picks a piece. */
export const unmuteFeedMusic = () => {
  setMuted(false);
};

/**
 * The Feed Music of a Feed (CONTEXT.md, Feed Music): plays the piece the
 * reader picked while the Feed is in sight, and draws the button that
 * silences it. Nothing while no music is picked.
 */
export function FeedMusic({ inSight }: { inSight: boolean }) {
  const piece = useFeedMusicPiece();
  const silent = useSyncExternalStore(subscribe, () => muted);
  useMusicWhile(piece, inSight && !silent);
  if (piece === undefined) return null;
  return (
    <FeedMusicButton
      muted={silent}
      label={silent ? unmute : mute}
      onPress={() => {
        setMuted(!silent);
      }}
    />
  );
}
