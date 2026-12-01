import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';

import { cn } from '../../lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 rounded-[14px] text-sm font-semibold transition-[colors,filter] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        default: 'silk-spectrum text-white shadow-[0_8px_20px_#b061ff44] hover:brightness-105',
        secondary: 'bg-sunk text-foreground hover:bg-border aria-pressed:bg-border',
        danger: 'bg-destructive-soft text-destructive hover:bg-destructive-soft/70',
        ghost: 'font-medium hover:bg-sunk',
      },
      size: { default: 'h-11 px-[22px]', sm: 'h-9 rounded-[12px] px-3.5 text-[13px]' },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

type ButtonProps = ComponentProps<'button'> &
  (
    | VariantProps<typeof buttonVariants>
    /** A one-off look the variants don't draw (a tab, a chip, a card): `className` alone styles it. */
    | { readonly variant: 'bare'; readonly size?: never }
  );

/** shadcn/ui's Button in the tokens of the design «Шовк». */
export function Button({ className, variant, size, ...props }: ButtonProps) {
  if (variant === 'bare') return <button className={className} {...props} />;
  return <button className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
