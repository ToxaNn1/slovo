import type { Spend } from '@slovo/contracts/studio';
import { useQuery } from '@tanstack/react-query';

import type { GenerationApi } from '../generation/generation-api';

export const SPEND_KEY = ['studio', 'spend'] as const;

const usd = (value: number) => `$${value.toFixed(2).replace(/\.00$/, '')}`;

/** The month's spend in the owner's words. */
export const spendText = (spend: Spend) =>
  `Витрачено цього місяця: ${usd(spend.monthUsd)} з ${usd(spend.monthCapUsd)}`;

/** «Витрачено цього місяця: $X з $30» and today's Generations. */
export function SpendLine({ api }: { api: Pick<GenerationApi, 'spend'> }) {
  const spend = useQuery({ queryKey: SPEND_KEY, queryFn: () => api.spend() });
  if (spend.data === undefined) return null;
  const { generationsToday, dailyCap, monthUsd, monthCapUsd } = spend.data;
  const near = monthUsd >= monthCapUsd * 0.8 || generationsToday >= dailyCap;
  return (
    <p className={near ? 'text-sm text-warn' : 'text-sm text-muted-foreground'}>
      {spendText(spend.data)} · сьогодні {generationsToday} з {dailyCap}
    </p>
  );
}
