import type { ComponentProps } from 'react';

import { cn } from '../../lib/utils';

/** A text field of the design «Шовк»: `.silk-field`, with size classes beside it. */
export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn('silk-field', className)} {...props} />;
}

/** The many-line field of the design «Шовк»: `.silk-field` on a `<textarea>`. */
export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cn('silk-field', className)} {...props} />;
}
