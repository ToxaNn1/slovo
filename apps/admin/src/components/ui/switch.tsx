import type { ComponentProps } from 'react';

import { cn } from '../../lib/utils';
import { Button } from './button';

/**
 * A switch of the design «Шовк»: a pill with its label and a white knob,
 * filled green while on. A click reports the flipped state to `onCheckedChange`.
 */
export function Switch({
  checked,
  onCheckedChange,
  className,
  children,
  ...props
}: Omit<ComponentProps<'button'>, 'onClick' | 'role' | 'type'> & {
  readonly checked: boolean;
  readonly onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <Button
      variant="bare"
      type="button"
      role="switch"
      aria-checked={checked}
      className={cn(
        'inline-flex min-h-9 min-w-[7.5rem] items-center justify-between gap-2.5 rounded-full border py-1 pr-1 pl-3 text-xs font-semibold whitespace-nowrap',
        checked
          ? 'border-transparent text-white shadow-[0_8px_18px_rgb(20_184_166/0.3)] [background:linear-gradient(90deg,#6EE7B7,#14B8A6)]'
          : 'border-border-strong bg-surface-solid text-foreground',
        'cursor-pointer focus-visible:outline-2 focus-visible:outline-ring',
        className,
      )}
      onClick={() => {
        onCheckedChange(!checked);
      }}
      {...props}
    >
      {children}
      <span
        aria-hidden
        className={cn(
          'size-7 flex-none rounded-full bg-white',
          checked ? 'shadow-[0_2px_6px_rgb(6_78_59/0.3)]' : 'border border-border',
        )}
      />
    </Button>
  );
}
