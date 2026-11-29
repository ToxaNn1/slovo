import type { Spend } from '@slovo/contracts/studio';
import { useQuery } from '@tanstack/react-query';

import { cn } from '../../lib/utils';
import type { GenerationApi } from '../generation/generation-api';

export const SPEND_KEY = ['studio', 'spend'] as const;

/** Dollars as the boards write them: «$4,20». */
export const usd = (value: number) => `$${value.toFixed(2).replace('.', ',')}`;
const usdWhole = (value: number) => `$${value.toFixed(2).replace(/\.00$/, '').replace('.', ',')}`;

/** The month's spend in the owner's words. */
export const spendText = (spend: Spend) =>
  `Витрачено цього місяця: ${usd(spend.monthUsd)} з ${usdWhole(spend.monthCapUsd)}`;

/** The month's spend and today's Generations, or null before they load. */
export function useSpend(api: Pick<GenerationApi, 'spend'>): Spend | null {
  return useQuery({ queryKey: SPEND_KEY, queryFn: () => api.spend() }).data ?? null;
}

/** What stops a new Generation: the month's or the day's cap, or null. */
export function spendLimit(spend: Spend | null): 'month' | 'day' | null {
  if (spend === null) return null;
  if (spend.monthUsd >= spend.monthCapUsd) return 'month';
  if (spend.generationsToday >= spend.dailyCap) return 'day';
  return null;
}

const level = (value: number, cap: number) =>
  value >= cap ? 'text-destructive' : value >= cap * 0.8 ? 'text-warn' : 'text-foreground';

/** «Витрачено цього місяця: $X з $30 · Сьогодні N з 30» over the create button. */
export function SpendLine({ spend }: { spend: Spend | null }) {
  if (spend === null) return null;
  const { generationsToday, dailyCap, monthUsd, monthCapUsd } = spend;
  return (
    <p className="flex flex-wrap justify-between gap-x-2 gap-y-0.5 text-[13px] text-muted-foreground">
      <span className="whitespace-nowrap">
        Витрачено цього місяця:{' '}
        <span className={cn('font-mono font-semibold', level(monthUsd, monthCapUsd))}>
          {usd(monthUsd)}
        </span>{' '}
        з <span className="font-mono">{usdWhole(monthCapUsd)}</span>
      </span>
      <span className="whitespace-nowrap">
        Сьогодні{' '}
        <span className={cn('font-mono font-semibold', level(generationsToday, dailyCap))}>
          {generationsToday}
        </span>{' '}
        з <span className="font-mono">{dailyCap}</span>
      </span>
    </p>
  );
}

/** The same numbers on a desktop: a card at the foot of the sidebar, with the month's bar. */
export function SpendCard({ spend }: { spend: Spend | null }) {
  if (spend === null) return null;
  const { generationsToday, dailyCap, monthUsd, monthCapUsd } = spend;
  const share = Math.min(1, monthCapUsd === 0 ? 1 : monthUsd / monthCapUsd);
  return (
    <div className="rounded-[14px] bg-sunk p-3.5 text-[13px] text-muted-foreground">
      <p>Витрачено цього місяця</p>
      <p>
        <span className={cn('font-mono font-semibold', level(monthUsd, monthCapUsd))}>
          {usd(monthUsd)}
        </span>{' '}
        з <span className="font-mono">{usdWhole(monthCapUsd)}</span>
      </p>
      <div className="mt-2 mb-2.5 h-1.5 overflow-hidden rounded-full bg-bar">
        <div
          className="h-full rounded-full bg-primary"
          style={{ width: `${String(share * 100)}%` }}
        />
      </div>
      <p>
        Сьогодні{' '}
        <span className={cn('font-mono font-semibold', level(generationsToday, dailyCap))}>
          {generationsToday}
        </span>{' '}
        з <span className="font-mono">{dailyCap}</span>
      </p>
    </div>
  );
}
