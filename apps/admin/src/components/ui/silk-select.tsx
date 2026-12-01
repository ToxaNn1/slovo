import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { cn } from '../../lib/utils';
import { Button } from './button';

/** One choice of a silk select: its name, and a small grey line under it if any. */
export interface SilkOption<V extends string> {
  readonly value: V;
  readonly label: string;
  readonly hint?: string;
}

/** How long typed letters keep adding up into one search of the names. */
const TYPE_AHEAD_MS = 600;

/**
 * A select of the design: a field that opens a rounded list under it, which
 * scrolls inside itself. A combobox with a listbox (the WAI-ARIA select-only
 * pattern): the arrows, Home and End move, Enter or Space picks, Esc closes,
 * and typing jumps to the first name that starts with the letters.
 */
export function SilkSelect<V extends string>({
  label,
  value,
  options,
  placeholder,
  onChange,
  disabled = false,
  title,
  prefix,
  align = 'left',
  className,
}: {
  /** The field's accessible name. */
  readonly label: string;
  readonly value: V | undefined;
  readonly options: readonly SilkOption<V>[];
  /** Shown while no option is chosen; it is never an option itself. */
  readonly placeholder?: string;
  readonly onChange: (value: V) => void;
  readonly disabled?: boolean;
  readonly title?: string | undefined;
  /** A quiet word before the choice inside the field. */
  readonly prefix?: ReactNode;
  /** The side of the field the list keeps to when it is wider than the field. */
  readonly align?: 'left' | 'right';
  readonly className?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const chosen = options.findIndex((option) => option.value === value);
  const [active, setActive] = useState(Math.max(chosen, 0));
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: '', at: 0 });

  // A press anywhere outside closes the list.
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!(event.target instanceof Node) || !root.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => {
      document.removeEventListener('pointerdown', away);
    };
  }, [open]);

  // The active option stays in view inside the list.
  useEffect(() => {
    const box = list.current;
    const item = box?.children[active];
    if (!open || box === null || !(item instanceof HTMLElement)) return;
    if (item.offsetTop < box.scrollTop) box.scrollTop = item.offsetTop;
    else if (item.offsetTop + item.offsetHeight > box.scrollTop + box.clientHeight) {
      box.scrollTop = item.offsetTop + item.offsetHeight - box.clientHeight;
    }
  }, [open, active]);

  const show = () => {
    setActive(Math.max(chosen, 0));
    setOpen(true);
  };
  const pick = (index: number) => {
    const option = options[index];
    setOpen(false);
    typed.current = { text: '', at: 0 };
    if (option !== undefined && option.value !== value) onChange(option.value);
  };
  const typeAhead = (key: string) => {
    const now = Date.now();
    const text = now - typed.current.at > TYPE_AHEAD_MS ? key : typed.current.text + key;
    typed.current = { text, at: now };
    const from = text.length === 1 ? active + 1 : active;
    const found = options
      .map((_, offset) => (from + offset) % options.length)
      .find((index) => options[index]?.label.toLowerCase().startsWith(text.toLowerCase()));
    if (found === undefined) return;
    if (open) setActive(found);
    else pick(found);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const last = options.length - 1;
    const move = (to: number) => {
      event.preventDefault();
      if (open) setActive(Math.min(Math.max(to, 0), last));
      else show();
    };
    switch (event.key) {
      case 'ArrowDown':
        move(active + 1);
        return;
      case 'ArrowUp':
        move(active - 1);
        return;
      case 'Home':
        move(0);
        return;
      case 'End':
        move(last);
        return;
      case 'Enter':
      case ' ':
        event.preventDefault();
        if (open) pick(active);
        else show();
        return;
      case 'Escape':
        if (open) {
          event.preventDefault();
          setOpen(false);
        }
        return;
      case 'Tab':
        setOpen(false);
        return;
      default:
        if (event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
          typeAhead(event.key);
        }
    }
  };

  const shown = options[chosen];
  return (
    <div ref={root} className="relative">
      <Button
        variant="bare"
        type="button"
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open ? `${id}-${String(active)}` : undefined}
        disabled={disabled}
        title={title}
        onClick={() => {
          if (open) setOpen(false);
          else show();
        }}
        onKeyDown={onKeyDown}
        className={cn(
          'flex w-full items-center gap-2 text-left whitespace-nowrap focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-default',
          className,
        )}
      >
        {prefix}
        <span className={cn('min-w-0 flex-1 truncate', shown === undefined && 'text-subtle')}>
          {shown?.label ?? placeholder}
        </span>
        <svg
          aria-hidden
          viewBox="0 0 12 12"
          className={cn('size-3 flex-none transition-transform', open && 'rotate-180')}
        >
          <path
            d="M3 4.5 6 7.5l3-3"
            fill="none"
            stroke="#8b85a6"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </Button>
      <ul
        ref={list}
        id={`${id}-list`}
        role="listbox"
        aria-label={label}
        hidden={!open}
        className={cn(
          'silk-scroll absolute top-[calc(100%+6px)] z-30 flex max-h-72 min-w-full flex-col gap-0.5 overflow-y-auto rounded-[14px] border border-surface-line bg-surface-solid p-1.5 text-sm shadow-[0_20px_50px_rgb(106_69_232/0.18)]',
          align === 'right' ? 'right-0' : 'left-0',
        )}
      >
        {options.map((option, index) => (
          <li
            key={option.value}
            id={`${id}-${String(index)}`}
            role="option"
            aria-selected={index === chosen}
            onPointerDown={(event) => {
              // Keeps the focus on the field.
              event.preventDefault();
            }}
            onPointerEnter={() => {
              setActive(index);
            }}
            onClick={() => {
              pick(index);
            }}
            className={cn(
              'flex cursor-pointer flex-col rounded-[10px] px-3 py-2 whitespace-nowrap',
              index === active && 'bg-row',
              index === chosen && 'font-semibold',
            )}
          >
            {option.label}
            {option.hint === undefined ? null : (
              <span className="font-mono text-[11px] font-normal text-subtle">{option.hint}</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
