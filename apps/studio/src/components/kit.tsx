import { type Mood, Rupor } from '@slovo/studio-scenes';
import { type ComponentProps, type ReactNode, useSyncExternalStore } from 'react';

import { cn } from '../lib/utils';

const WIDE = '(min-width: 1024px)';
const wideQuery = () =>
  typeof window === 'undefined' || typeof window.matchMedia !== 'function'
    ? null
    : window.matchMedia(WIDE);

/** True on a desktop-wide window (Tailwind's lg): the sidebar layout. */
export function useWide(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const query = wideQuery();
      query?.addEventListener('change', onChange);
      return () => query?.removeEventListener('change', onChange);
    },
    () => wideQuery()?.matches ?? false,
  );
}

/*
 * The parts of the owner's boards «Студія Рупора v2»: a screen with its
 * header, a scrolling body and a bottom action bar; chips, segments, sheets.
 */

/**
 * One screen: header (title, mono subline, back), scrolling body, bottom bar.
 * On a desktop (lg) the `tools` move into the header and the bar becomes a
 * card to the right of the body, with the `aside` (shown there only) on top.
 */
export function Screen({
  title,
  sub,
  onBack,
  tools,
  aside,
  bar,
  children,
}: {
  title: string;
  sub?: string | undefined;
  onBack?: (() => void) | undefined;
  tools?: ReactNode;
  aside?: ReactNode;
  bar?: ReactNode;
  children: ReactNode;
}) {
  const wide = useWide();
  const hasBar = bar !== undefined && bar !== null;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex min-h-14 flex-none items-center gap-0.5 px-2 pt-[calc(env(safe-area-inset-top)+8px)] pb-1 lg:min-h-[76px] lg:gap-6 lg:px-10 lg:pt-3">
        {onBack && (
          <button
            type="button"
            aria-label="Назад"
            onClick={onBack}
            className="grid size-11 flex-none place-items-center rounded-xl"
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
        )}
        <div className="min-w-0 flex-1 px-2">
          <h1 className="truncate font-display text-[19px] font-semibold tracking-[-0.01em] lg:text-2xl">
            {title}
          </h1>
          {sub !== undefined && sub !== '' && (
            <p className="mt-px truncate font-mono text-xs text-subtle">{sub}</p>
          )}
        </div>
        {wide && tools !== undefined && <div className="w-[420px] flex-none">{tools}</div>}
      </header>
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row lg:gap-8 lg:px-10 lg:pb-8">
        <div className="relative flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto px-4 pt-1 pb-6 lg:px-0">
          {!wide && tools !== undefined && <div className="mb-5">{tools}</div>}
          {children}
        </div>
        {hasBar && (
          <div className="flex flex-none flex-col gap-2 bg-background px-4 pt-2.5 pb-[var(--bar-bottom,10px)] lg:w-[360px] lg:gap-4 lg:self-start lg:rounded-[22px] lg:border lg:border-border lg:bg-surface lg:p-[22px]">
            {wide && aside}
            {bar}
          </div>
        )}
      </div>
    </div>
  );
}

/** The one strong action: 52 px, violet; switched off it turns grey. */
export const bigButtonClass =
  'h-[52px] w-full rounded-2xl bg-primary text-[17px] font-semibold text-primary-foreground disabled:bg-border-strong disabled:text-muted-foreground';

export function BigButton({ className, ...props }: ComponentProps<'button'>) {
  return <button className={cn(bigButtonClass, className)} {...props} />;
}

/** A second action next to or under the big one. */
export function SoftButton({ className, ...props }: ComponentProps<'button'>) {
  return (
    <button
      className={cn(
        'min-h-11 rounded-xl bg-sunk px-3.5 text-[15px] font-medium disabled:opacity-50',
        className,
      )}
      {...props}
    />
  );
}

/** A round chip: violet when picked. */
export function Chip({
  on,
  className,
  ...props
}: ComponentProps<'button'> & { on?: boolean | undefined }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      className={cn(
        'min-h-11 rounded-full bg-sunk px-4 text-[15px] font-medium text-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground disabled:opacity-50',
        className,
      )}
      {...props}
    />
  );
}

/** A labelled group of chips, one of which is picked. */
export function ChipChoice<T extends string>({
  label,
  value,
  options,
  nameOf,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly T[];
  nameOf: (option: T) => string;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label}>
      <SectionLabel>{label}</SectionLabel>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <Chip
            key={option}
            on={option === value}
            onClick={() => {
              onChange(option);
            }}
          >
            {nameOf(option)}
          </Chip>
        ))}
      </div>
    </div>
  );
}

/** A section's small grey heading, with an optional mono note on the right. */
export function SectionLabel({ children, note }: { children: ReactNode; note?: string }) {
  return (
    <div className="mb-2.5 flex items-baseline justify-between">
      <span className="text-sm font-semibold text-muted-foreground">{children}</span>
      {note !== undefined && <span className="font-mono text-xs text-subtle">{note}</span>}
    </div>
  );
}

/** Segments on a sunk track: the picked one lifts onto the surface. */
export function Segments({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      role="group"
      aria-label={label}
      className="grid auto-cols-fr grid-flow-col gap-1 rounded-[14px] bg-sunk p-1"
    >
      {children}
    </div>
  );
}

export const segmentClass =
  'flex h-11 items-center justify-center rounded-[11px] text-sm font-semibold text-muted-foreground aria-pressed:bg-surface aria-pressed:text-foreground aria-pressed:shadow-[0_1px_3px_rgb(0_0_0/.2)] aria-[current=page]:bg-surface aria-[current=page]:text-foreground aria-[current=page]:shadow-[0_1px_3px_rgb(0_0_0/.2)]';

/** Inputs on the boards: flat surface, no border, 16 px text. */
export const inputClass =
  'w-full rounded-[14px] bg-surface px-4 text-base text-foreground outline-none placeholder:text-subtle focus-visible:ring-2 focus-visible:ring-ring';

/** A coloured note: a dot and a bold first line. */
export function Banner({
  tone,
  title,
  children,
}: {
  tone: 'warn' | 'info' | 'destructive';
  title: string;
  children?: ReactNode;
}) {
  const mix = {
    warn: 'bg-[color-mix(in_oklch,var(--warn)_16%,var(--surface))]',
    info: 'bg-[color-mix(in_oklch,var(--info)_14%,var(--surface))]',
    destructive: 'bg-[color-mix(in_oklch,var(--destructive)_14%,var(--surface))]',
  }[tone];
  const dot = { warn: 'bg-warn', info: 'bg-info', destructive: 'bg-destructive' }[tone];
  return (
    <div role="alert" className={cn('flex items-start gap-3 rounded-[18px] px-3.5 py-3', mix)}>
      <span className={cn('mt-1.5 size-2.5 flex-none rounded-full', dot)} />
      <div>
        <p className="font-semibold">{title}</p>
        {children !== undefined && <div className="text-sm text-muted-foreground">{children}</div>}
      </div>
    </div>
  );
}

/** The board's line icons. */
const ICONS = {
  plus: 'M12 5v14M5 12h14',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  note: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  upload: 'M12 16V4M7 9l5-5 5 5M4 20h16',
} as const;

export function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="flex-none"
      aria-hidden
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

/** Рупор on his soft violet disc, as the boards draw him. */
export function RuporBadge({ mood, size }: { mood: Mood; size: number }) {
  return (
    <div className="relative flex-none" style={{ width: size, height: size }}>
      <div className="absolute inset-[8%] rounded-full bg-[color-mix(in_oklch,var(--primary)_18%,var(--sunk))]" />
      <div className="absolute inset-0 grid place-items-center" role="img" aria-label="Рупор">
        <Rupor mood={mood} width={size * 0.62} ground="dark" />
      </div>
    </div>
  );
}

/** A sheet that rises from the bottom over a scrim; a tap on the scrim closes it. */
export function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-20 mx-auto flex max-w-[430px] flex-col justify-end lg:max-w-none lg:items-center lg:justify-center">
      <button
        type="button"
        aria-label="Закрити"
        onClick={onClose}
        className="absolute inset-0 bg-scrim"
      />
      <div
        role="dialog"
        aria-label={title}
        className="relative flex max-h-[82%] animate-rise flex-col gap-3 rounded-t-3xl bg-surface px-4 pt-2 pb-[calc(env(safe-area-inset-bottom)+16px)] lg:w-[560px] lg:rounded-3xl lg:px-6 lg:pt-5 lg:pb-6"
      >
        <span className="mb-1 h-[5px] w-9 self-center rounded-full bg-border-strong lg:hidden" />
        <h2 className="font-display text-lg font-semibold">{title}</h2>
        {children}
      </div>
    </div>
  );
}
