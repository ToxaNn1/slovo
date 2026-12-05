import { useState, type ReactNode } from 'react';

import { cssGradient, Meter, type Gradient } from './charts';

/**
 * A tile of one number of a reader: its label, the number big, and a muted
 * line or a bar under it. A group by its label, so a list or a chart of the
 * same name on the page stays apart from it.
 */
export function StatTile({
  label,
  value,
  gradient = 'violet',
  children,
}: {
  readonly label: string;
  readonly value: string;
  readonly gradient?: Gradient;
  readonly children?: ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="relative flex min-w-0 flex-col gap-1.5 overflow-hidden rounded-[22px] bg-row p-4"
    >
      <span
        aria-hidden
        className="absolute inset-x-4 top-0 h-[3px] rounded-b-full"
        style={{ background: cssGradient(gradient) }}
      />
      <span className="text-xs font-medium text-label">{label}</span>
      <span className="truncate font-display text-[28px] leading-none font-semibold tabular-nums">
        {value}
      </span>
      {children}
    </div>
  );
}

/** The XP into the Level reached as a bar, named by the Level it leads to. */
export function LevelMeter({
  level,
  progress,
  toNext,
}: {
  readonly level: number;
  readonly progress: number;
  readonly toNext: number;
}) {
  const name = `До рівня ${String(level + 1)}`;
  return (
    <div
      role="meter"
      aria-label={name}
      aria-valuemin={0}
      aria-valuemax={toNext}
      aria-valuenow={progress}
      className="flex flex-col gap-1"
    >
      <Meter percent={toNext === 0 ? 100 : (progress / toNext) * 100} label={name} />
      <span className="font-mono text-[11px] text-subtle tabular-nums">
        {`${String(progress)} / ${String(toNext)} XP`}
      </span>
    </div>
  );
}

/** How chips of a kind look: a soft tint of its colour, readable in both themes. */
export type ChipTone = 'ok' | 'warn' | 'primary' | 'plain';

const CHIP_TONES: Readonly<Record<ChipTone, string>> = {
  ok: 'bg-ok-soft text-ok',
  warn: 'bg-warn-soft text-warn',
  primary: 'bg-primary-soft text-primary',
  plain: 'bg-sunk text-foreground',
};

/** How many chips a list shows before «Показати всі». */
const FIRST_CHIPS = 20;

/** Texts as chips that wrap; past the first 20, the rest on «Показати всі (N)». */
export function Chips({
  items,
  tone = 'plain',
}: {
  readonly items: readonly string[];
  readonly tone?: ChipTone;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, FIRST_CHIPS);
  return (
    <>
      <ul className="flex max-h-60 min-w-0 flex-wrap content-start gap-1.5 overflow-y-auto">
        {shown.map((item, index) => (
          <li
            key={index}
            className={`max-w-full truncate rounded-full px-2.5 py-1 text-xs font-medium ${CHIP_TONES[tone]}`}
          >
            {item}
          </li>
        ))}
      </ul>
      {all || items.length <= FIRST_CHIPS ? null : (
        <button
          type="button"
          className="self-start rounded-full bg-sunk px-3 py-1.5 text-xs font-semibold text-primary hover:brightness-105"
          onClick={() => {
            setAll(true);
          }}
        >
          {`Показати всі (${String(items.length)})`}
        </button>
      )}
    </>
  );
}

/** A white tile of a card with its title, the count on the right, and what it holds. */
export function InnerBlock({
  title,
  count,
  className = '',
  children,
}: {
  readonly title: string;
  readonly count?: number;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className={`flex min-w-0 flex-col gap-2.5 rounded-[22px] bg-row p-[18px] ${className}`}
    >
      <h4 className="flex items-baseline justify-between gap-2.5 text-sm font-semibold">
        <span className="truncate">{title}</span>
        {count === undefined ? null : (
          <span className="font-mono text-xs text-muted-foreground tabular-nums">{count}</span>
        )}
      </h4>
      {children}
    </section>
  );
}
