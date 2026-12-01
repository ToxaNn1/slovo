import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';

import { adminApi } from '../api';
import { forgetSignedOut, type SignedInAdmin } from '../session';
import type { Theme } from '../theme';
import { Button } from './ui/button';

const ROLE_LABEL = { owner: 'Власник', admin: 'Адмін' } as const;

const THEMES: readonly (readonly [Theme, string, string])[] = [
  ['light', '☀', 'Світла'],
  ['dark', '☾', 'Темна'],
];

const itemClass =
  'flex h-10 items-center rounded-xl px-2.5 text-left text-sm font-medium hover:bg-sunk disabled:opacity-50';

/**
 * The signed-in Admin user as the avatar at the end of the header; it opens
 * the Theme, «Мої сесії» and «Вийти». Escape or a click outside closes it.
 */
export function AccountMenu({
  admin,
  theme,
  setTheme,
}: {
  readonly admin: SignedInAdmin;
  readonly theme: Theme;
  readonly setTheme: (theme: Theme) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();
  const signOut = useMutation({
    mutationFn: () => adminApi.signOut(),
    onSuccess: () => forgetSignedOut(queryClient),
  });

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      const outside =
        event.type === 'pointerdown' &&
        event.target instanceof Node &&
        !root.current?.contains(event.target);
      if (outside || (event instanceof KeyboardEvent && event.key === 'Escape')) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  return (
    <div ref={root} className="relative flex-none">
      <Button
        variant="bare"
        type="button"
        aria-expanded={open}
        aria-label={`${admin.email} ${ROLE_LABEL[admin.role]}`}
        title={`${admin.email} · ${ROLE_LABEL[admin.role]}`}
        onClick={() => {
          setOpen(!open);
        }}
        className="grid size-10 place-items-center rounded-full bg-ink font-display text-sm font-semibold text-ink-foreground uppercase"
      >
        {admin.email.slice(0, 1)}
      </Button>
      {open ? (
        <div className="silk-rise absolute top-[calc(100%+10px)] right-0 z-30 flex w-[280px] flex-col gap-3 rounded-[22px] border border-surface-line bg-surface-solid/95 p-4 text-foreground shadow-pop backdrop-blur-[24px] max-[760px]:w-[min(320px,calc(100vw-20px))]">
          <div className="flex items-center gap-3">
            <span
              aria-hidden
              className="grid size-10 flex-none place-items-center rounded-full bg-ink font-display text-[15px] font-semibold text-ink-foreground uppercase"
            >
              {admin.email.slice(0, 1)}
            </span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="truncate text-sm font-semibold">{admin.email}</span>
              <span className="text-xs text-subtle">{ROLE_LABEL[admin.role]}</span>
            </span>
          </div>
          <div className="h-px bg-border" />
          <span className="text-[11px] font-semibold tracking-[0.08em] text-subtle uppercase">
            Тема
          </span>
          <div className="flex gap-1 rounded-[14px] bg-sunk p-1">
            {THEMES.map(([id, icon, label]) => (
              <Button
                variant="bare"
                key={id}
                type="button"
                aria-pressed={theme === id}
                onClick={() => {
                  setTheme(id);
                }}
                className="h-9 flex-1 rounded-[11px] text-[13px] font-medium aria-pressed:bg-surface-solid aria-pressed:font-semibold aria-pressed:shadow-[0_2px_8px_rgb(27_22_48/0.08)]"
              >
                <span aria-hidden>{icon} </span>
                {label}
              </Button>
            ))}
          </div>
          <div className="h-px bg-border" />
          <div className="flex flex-col">
            <Link
              to="/sessions"
              search={(previous) => previous}
              onClick={() => {
                setOpen(false);
              }}
              className={`${itemClass} text-foreground no-underline`}
            >
              Мої сесії
            </Link>
            <Button
              variant="bare"
              type="button"
              disabled={signOut.isPending}
              onClick={() => {
                signOut.mutate();
              }}
              className={`${itemClass} text-destructive`}
            >
              Вийти
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
