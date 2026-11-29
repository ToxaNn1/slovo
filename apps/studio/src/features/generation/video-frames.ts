import { MAX_VIDEO_FRAMES } from '@slovo/contracts/studio';

/** The moments a reference video is cut at: one frame a second, at most 60. */
export function frameTimes(seconds: number): number[] {
  const count = Math.min(MAX_VIDEO_FRAMES, Math.max(1, Math.ceil(seconds)));
  return Array.from({ length: count }, (_, at) => Math.min(at, Math.max(0, seconds - 0.05)));
}

/** Cuts a video into frames in the browser: what the Generation sends instead of the video. */
export type FrameCutter = (video: File) => Promise<Blob[]>;

const once = (target: HTMLVideoElement, event: string) =>
  new Promise<void>((resolve, reject) => {
    target.addEventListener(
      event,
      () => {
        resolve();
      },
      { once: true },
    );
    target.addEventListener(
      'error',
      () => {
        reject(new Error('the video does not play'));
      },
      {
        once: true,
      },
    );
  });

/** The browser's cutter: a hidden <video>, one JPEG a second off a canvas. */
export const canvasFrameCutter: FrameCutter = async (file) => {
  const url = URL.createObjectURL(file);
  try {
    const video = document.createElement('video');
    video.muted = true;
    video.preload = 'auto';
    video.src = url;
    await once(video, 'loadedmetadata');
    const width = Math.min(720, video.videoWidth);
    const height = Math.round((video.videoHeight / Math.max(1, video.videoWidth)) * width);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (context === null) throw new Error('no canvas');
    const frames: Blob[] = [];
    for (const time of frameTimes(video.duration)) {
      video.currentTime = time;
      await once(video, 'seeked');
      context.drawImage(video, 0, 0, width, height);
      const frame = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, 'image/jpeg', 0.8);
      });
      if (frame !== null) frames.push(frame);
    }
    return frames;
  } finally {
    URL.revokeObjectURL(url);
  }
};
