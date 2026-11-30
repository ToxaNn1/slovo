import type { ReactNode } from 'react';

import { cn } from '../../lib/utils';

/**
 * A silk placeholder of what is still loading: a soft block with a slow
 * shimmer (still with reduced motion). Hidden from assistive technology; the
 * loading group around it says «Завантаження» once.
 */
export function Skeleton({ className }: { readonly className?: string }) {
  return <span aria-hidden className={cn('silk-skeleton block rounded-[12px]', className)} />;
}

/** A loading group: one status for screen readers, the placeholders inside. */
export function Loading({
  className,
  children,
}: {
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <div role="status" aria-busy="true" aria-label="Завантаження" className={className}>
      {children}
    </div>
  );
}

/** The shape a card's content takes while it loads. */
export type SkeletonShape = 'chart' | 'list' | 'table' | 'bars' | 'donut' | 'figure' | 'text';

const LIST_WIDTHS = ['w-4/5', 'w-3/5', 'w-2/3', 'w-1/2', 'w-3/4', 'w-2/5'] as const;
const BAR_HEIGHTS = ['h-[40%]', 'h-[70%]', 'h-[55%]', 'h-[85%]', 'h-[45%]', 'h-[65%]'] as const;

/** The body of a loading card in the shape of what it will hold. */
export function SkeletonBody({
  shape,
  rows = 4,
}: {
  readonly shape: SkeletonShape;
  readonly rows?: number;
}) {
  switch (shape) {
    case 'chart':
      return <Skeleton className="h-[200px] w-full rounded-[18px]" />;
    case 'bars':
      return (
        <div className="flex h-[140px] items-end gap-2.5">
          {BAR_HEIGHTS.map((height) => (
            <Skeleton key={height} className={`${height} flex-1 rounded-[10px]`} />
          ))}
        </div>
      );
    case 'donut':
      return (
        <div className="flex flex-col items-center gap-4">
          <Skeleton className="size-[130px] rounded-full" />
          <Skeleton className="h-3 w-2/3" />
        </div>
      );
    case 'figure':
      return (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-8 w-28" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      );
    case 'table':
      return (
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-3 w-1/2 rounded-full" />
          {Array.from({ length: rows }, (_, index) => (
            <Skeleton key={index} className="h-11 w-full rounded-[14px]" />
          ))}
        </div>
      );
    case 'list':
      return (
        <ul className="flex flex-col gap-3">
          {Array.from({ length: rows }, (_, index) => (
            <li key={index} className="flex items-center gap-3">
              <Skeleton className="size-8 flex-none rounded-full" />
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <Skeleton className={`h-3 ${LIST_WIDTHS[index % LIST_WIDTHS.length] ?? 'w-1/2'}`} />
                <Skeleton className="h-2.5 w-1/4" />
              </div>
            </li>
          ))}
        </ul>
      );
    case 'text':
      return (
        <div className="flex flex-col gap-2">
          {Array.from({ length: rows }, (_, index) => (
            <Skeleton
              key={index}
              className={`h-3 ${LIST_WIDTHS[index % LIST_WIDTHS.length] ?? 'w-1/2'}`}
            />
          ))}
        </div>
      );
  }
}

/** A glass card of the design while it loads: a title bar and a body of its shape. */
export function SkeletonCard({
  shape,
  rows,
  className,
}: {
  readonly shape: SkeletonShape;
  readonly rows?: number;
  readonly className?: string;
}) {
  return (
    <div
      className={cn(
        'silk-card flex min-w-0 flex-col gap-4 rounded-[28px] p-[22px] max-[760px]:rounded-[22px] max-[760px]:p-4',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-4 w-32 rounded-full" />
        <Skeleton className="h-3 w-14 rounded-full" />
      </div>
      <SkeletonBody shape={shape} {...(rows === undefined ? {} : { rows })} />
    </div>
  );
}

/** A loading page section: cards of the given shapes in the page's grid. */
export function SkeletonCards({
  shapes,
  className,
}: {
  readonly shapes: readonly SkeletonShape[];
  readonly className?: string;
}) {
  return (
    <Loading className={cn('grid gap-[18px]', className)}>
      {shapes.map((shape, index) => (
        <SkeletonCard key={index} shape={shape} />
      ))}
    </Loading>
  );
}
