import type { ReactNode } from 'react';

/** A glass card on the page, or a white tile inside a card. */
export type PanelTone = 'card' | 'inner';

const TONES: Record<PanelTone, { readonly frame: string; readonly title: string }> = {
  card: {
    frame:
      'silk-card silk-rise gap-3.5 rounded-[28px] p-[22px] max-[760px]:rounded-[22px] max-[760px]:p-4',
    title: 'font-display text-base font-semibold',
  },
  inner: {
    frame: 'gap-3 rounded-[22px] bg-row p-[18px]',
    title: 'text-sm font-semibold',
  },
};

/**
 * A figure of the design «Шовк»: its title, a `meta` on the right (muted text:
 * the source or the unit; or a node of its own, such as a badge), what it holds, and a `note` at its foot.
 */
export function Panel({
  label,
  meta,
  note,
  tone = 'card',
  className = '',
  children,
}: {
  readonly label: string;
  readonly meta?: ReactNode;
  readonly note?: ReactNode;
  readonly tone?: PanelTone;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  const look = TONES[tone];
  return (
    <figure aria-label={label} className={`m-0 flex min-w-0 flex-col ${look.frame} ${className}`}>
      <figcaption className="flex items-baseline justify-between gap-2.5">
        <span className={look.title}>{label}</span>
        {typeof meta === 'string' ? (
          <span className="flex-none font-mono text-[11px] text-subtle">{meta}</span>
        ) : (
          meta
        )}
      </figcaption>
      <div className="min-h-0">{children}</div>
      {note !== undefined && note !== null && <p className="mt-auto text-xs text-label">{note}</p>}
    </figure>
  );
}
