import type { FreestyleVideo } from '@slovo/contracts/studio';
import { FRAME_SIZES, FREESTYLE_FRAME_PATH, readFrameMessage } from '@slovo/studio-scenes';
import { type ComponentType, useEffect, useRef } from 'react';

/** What the page's Player of a free-style video is given. */
export interface FreestylePreviewProps {
  video: FreestyleVideo;
  /** A compile or runtime error the frame met in the module. */
  onError: (error: string) => void;
}

/** The free-style preview: the sandboxed Player frame, replaced by a fake in tests. */
export type FreestylePreview = ComponentType<FreestylePreviewProps>;

/**
 * The Player of a free-style video (#2256) in a sandboxed frame: an opaque
 * origin with scripts only, so the module reaches nothing of the page. The
 * page speaks only to that frame's window and hears only from it.
 */
export function FramePreview({ video, onError }: FreestylePreviewProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const shown = useRef(video);
  const ready = useRef(false);
  const reported = useRef(onError);
  useEffect(() => {
    reported.current = onError;
  }, [onError]);

  useEffect(() => {
    shown.current = video;
    if (ready.current) frame.current?.contentWindow?.postMessage({ kind: 'show', video }, '*');
  }, [video]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const own = frame.current?.contentWindow;
      if (own === null || own === undefined || event.source !== own) return;
      const message = readFrameMessage(event.data);
      if (message === undefined) return;
      if (message.kind === 'ready') {
        ready.current = true;
        // The frame's origin is opaque; it was checked above by its window.
        own.postMessage({ kind: 'show', video: shown.current }, '*');
      } else reported.current(message.error);
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
    };
  }, []);

  const { width, height } = FRAME_SIZES[video.size];
  return (
    <iframe
      ref={frame}
      title="Попередній перегляд"
      src={FREESTYLE_FRAME_PATH}
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      style={{ aspectRatio: `${String(width)} / ${String(height)}` }}
      className="mx-auto block max-h-[60vh] w-full max-w-[360px] rounded-[10px] border-0 bg-sunk"
    />
  );
}
