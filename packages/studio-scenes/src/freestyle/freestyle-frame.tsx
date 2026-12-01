import type { FreestyleVideo } from '@slovo/contracts/studio';
import { Player } from '@remotion/player';
import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';

import { FRAME_SIZES, FPS } from '../timeline';
import { freestyleDurationInFrames } from './freestyle-api';
import { FreestyleComposition } from './freestyle-composition';
import { FREESTYLE_AUDIO_TAGS } from './freestyle-sound';
import { type FrameMessage, readPageMessage } from './frame-protocol';

/*
 * The inside of the page's sandboxed Player frame (#2256). The module runs
 * here, in an opaque origin under `FREESTYLE_FRAME_CSP`: no cookies, no
 * storage, no network, nothing of the page.
 */

const tell = (message: FrameMessage) => {
  // The page's origin is not known to an opaque frame; the page checks the source.
  window.parent.postMessage(message, '*');
};

interface FrameProps extends Record<string, unknown> {
  video: FreestyleVideo;
  onModuleError: (error: string) => void;
}

function FrameComposition(props: FrameProps) {
  return <FreestyleComposition {...props} />;
}

function FreestyleFrame() {
  const [video, setVideo] = useState<FreestyleVideo | undefined>(undefined);
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window.parent) return;
      const message = readPageMessage(event.data);
      if (message !== undefined) setVideo(message.video);
    };
    window.addEventListener('message', onMessage);
    tell({ kind: 'ready' });
    return () => {
      window.removeEventListener('message', onMessage);
    };
  }, []);
  const onModuleError = useCallback((error: string) => {
    tell({ kind: 'error', error });
  }, []);
  if (video === undefined) return null;
  const size = FRAME_SIZES[video.size];
  const inputProps: FrameProps = { video, onModuleError };
  return (
    <Player
      key={video.module}
      component={FrameComposition}
      inputProps={inputProps}
      durationInFrames={freestyleDurationInFrames(video)}
      fps={FPS}
      compositionWidth={size.width}
      compositionHeight={size.height}
      style={{ width: '100%', height: '100%' }}
      numberOfSharedAudioTags={FREESTYLE_AUDIO_TAGS}
      controls
      loop
      autoPlay
      initiallyMuted
    />
  );
}

/** Starts the frame's Player in its page's root element. */
export function mountFreestyleFrame(root: HTMLElement) {
  createRoot(root).render(
    <StrictMode>
      <FreestyleFrame />
    </StrictMode>,
  );
}
