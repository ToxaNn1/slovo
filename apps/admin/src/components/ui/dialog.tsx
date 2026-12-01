import { useEffect, useRef, type ComponentProps, type RefObject } from 'react';

import { cn } from '../../lib/utils';

/**
 * The shell of every modal of the admin: a native modal `<dialog>`, a «Шовк»
 * sheet in the middle of the screen. The browser keeps focus inside and makes
 * the page inert; Esc or the back gesture call `onClose`. Width and padding
 * come from `className`.
 */
export function Dialog({
  onClose,
  initialFocus,
  className,
  ...props
}: Omit<ComponentProps<'dialog'>, 'onCancel' | 'ref' | 'open'> & {
  readonly onClose: () => void;
  /** The control that takes focus once the dialog opens. */
  readonly initialFocus?: RefObject<HTMLElement | null>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    dialogRef.current?.showModal();
    initialFocus?.current?.focus();
  }, [initialFocus]);

  return (
    <dialog
      ref={dialogRef}
      className={cn(
        'm-auto w-[calc(100%-2rem)] flex-col silk-sheet rounded-[24px] overscroll-contain open:flex',
        className,
      )}
      onCancel={(event) => {
        // Esc or the back gesture: React unmounts the dialog, the browser does not close it.
        event.preventDefault();
        onClose();
      }}
      {...props}
    />
  );
}
