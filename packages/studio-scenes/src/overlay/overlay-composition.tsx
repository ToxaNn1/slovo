import type { Overlay, Size, Source } from '@slovo/contracts/studio';
import { AbsoluteFill, OffthreadVideo, Sequence, useCurrentFrame } from 'remotion';

import type { Box } from '../layout';
import { fitText } from '../fit';
import { FAMILIES, Fonts, RED } from '../look';
import { cl, eBack, eOut, prog } from '../motion';
import { Rupor } from '../rupor';
import { FPS } from '../timeline';
import { overlayLayout } from './overlay-layout';

export interface OverlayCompositionProps {
  /** Where the uploaded video plays from: an R2 URL on the server, a blob URL in the page. */
  readonly sourceUrl: string;
  readonly source: Pick<Source, 'seconds' | 'width' | 'height'>;
  readonly overlay: Overlay;
  readonly size: Size;
}

const at = (box: Box) =>
  ({
    position: 'absolute',
    left: box.left,
    top: box.top,
    width: box.right - box.left,
    height: box.bottom - box.top,
  }) as const;

/** The SLOVO wordmark on its red badge, as the account's posts carry it. */
export function Logo({ box, opacity }: { box: Box; opacity: number }) {
  const height = box.bottom - box.top;
  return (
    <div
      style={{
        ...at(box),
        opacity,
        background: RED.bg,
        borderRadius: height * 0.28,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: RED.cream,
        fontFamily: FAMILIES.word,
        fontWeight: 900,
        fontSize: height * 0.5,
        letterSpacing: height * 0.02,
        lineHeight: 1,
      }}
    >
      SLOVO
    </div>
  );
}

function TextLine({ box, text, unit }: { box: Box; text: string; unit: number }) {
  const width = box.right - box.left;
  const height = box.bottom - box.top;
  const pad = 28 * unit;
  const fit = fitText(text, {
    face: 'word',
    max: 72 * unit,
    min: 30 * unit,
    width: width - pad * 2,
    maxLines: 2,
    height: height - pad,
    lineHeight: 1.1,
  });
  return (
    <div style={{ ...at(box), display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div
        style={{
          background: 'rgba(20, 12, 10, 0.72)',
          color: RED.cream,
          borderRadius: 24 * unit,
          padding: `${String(pad / 2)}px ${String(pad)}px`,
          fontFamily: FAMILIES.word,
          fontWeight: 800,
          fontSize: fit.size,
          lineHeight: 1.1,
          textAlign: 'center',
        }}
      >
        {fit.lines.map((line, index) => (
          <div key={index}>{line}</div>
        ))}
      </div>
    </div>
  );
}

function EndCard({
  link,
  width,
  height,
  unit,
}: {
  link: string;
  width: number;
  height: number;
  unit: number;
}) {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const shorter = Math.min(width, height);
  const k = eBack(prog(t, 0, 0.4));
  const kl = eOut(prog(t, 0.35, 0.3));
  const rupor = shorter * 0.42;
  return (
    <AbsoluteFill
      style={{
        background: RED.bg,
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'column',
        gap: 36 * unit,
        opacity: cl(t / 0.2),
      }}
    >
      <div style={{ transform: `scale(${String(k)})` }}>
        <Rupor mood="celebrates" width={rupor} ground="red" pulse={1 + 0.05 * Math.sin(t * 8)} />
      </div>
      <div
        style={{
          fontFamily: FAMILIES.word,
          fontWeight: 900,
          fontSize: shorter * 0.14,
          color: RED.cream,
          lineHeight: 1,
          transform: `scale(${String(k)})`,
        }}
      >
        SLOVO
      </div>
      <div
        style={{
          fontFamily: FAMILIES.ui,
          fontWeight: 700,
          fontSize: shorter * 0.05,
          color: RED.ink,
          background: RED.cream,
          borderRadius: 999,
          padding: `${String(18 * unit)}px ${String(44 * unit)}px`,
          opacity: kl,
        }}
      >
        {link}
      </div>
    </AbsoluteFill>
  );
}

/**
 * «Наш логотип на відео» (#2255): the uploaded video, cropped or fitted to
 * the size, with the SLOVO logo, Рупор's sticker and a text line over it,
 * then the end card with the app's link.
 */
export function OverlayComposition({ sourceUrl, source, overlay, size }: OverlayCompositionProps) {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const place = overlayLayout(size, source, overlay);
  const sourceFrames = Math.max(1, Math.round(source.seconds * FPS));
  const fill = { width: '100%', height: '100%', objectFit: 'fill' } as const;
  return (
    <AbsoluteFill style={{ background: '#000', overflow: 'hidden' }}>
      <Fonts />
      <Sequence durationInFrames={sourceFrames}>
        {place.backdrop !== null && (
          <div style={{ ...at(place.backdrop), filter: 'blur(40px) brightness(0.7)' }}>
            <OffthreadVideo src={sourceUrl} muted style={fill} />
          </div>
        )}
        <div style={at(place.video)}>
          <OffthreadVideo src={sourceUrl} style={fill} />
        </div>
        {overlay.text !== null && place.text !== null && (
          <TextLine box={place.text} text={overlay.text.text} unit={place.unit} />
        )}
        {overlay.sticker !== null && place.sticker !== null && (
          <div style={at(place.sticker)}>
            <Rupor
              mood={overlay.sticker.mood === '' ? 'shouts' : overlay.sticker.mood}
              width={place.sticker.right - place.sticker.left}
              ground="cream"
              wobble={0.06 * Math.sin(t * 3)}
              pulse={1 + 0.06 * Math.sin(t * 8)}
            />
          </div>
        )}
        <Logo box={place.logo} opacity={overlay.logo.opacity} />
      </Sequence>
      {overlay.endCard !== null && (
        <Sequence from={sourceFrames}>
          <EndCard
            link={overlay.endCard.link}
            width={place.width}
            height={place.height}
            unit={place.unit}
          />
        </Sequence>
      )}
    </AbsoluteFill>
  );
}
