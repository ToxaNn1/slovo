import type { UsdRate } from '@slovo/contracts/admin-api';
import { useQuery } from '@tanstack/react-query';

import { adminApi } from '../../api';
import { useCurrency, type Currency } from '../../currency';
import { Button } from '../ui/button';
import { Loading, Skeleton } from '../ui/skeleton';

const PILL =
  'rounded-full border border-border px-3 py-1 text-sm aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground';
/** The pills on a deep card: white glass, the picked one white. */
const DEEP_PILL =
  'rounded-full px-3.5 py-1 text-xs font-bold text-white aria-pressed:bg-white aria-pressed:text-[#2a1b6b]';

/** Dollars of the cents: whole dollars without cents, «$4.50» with them. */
export function usd(cents: number): string {
  const dollars = cents / 100;
  return `$${Number.isInteger(dollars) ? String(dollars) : dollars.toFixed(2)}`;
}

/** Whole hryvnias of the dollar cents at the rate, «2 013 ₴». */
const uah = (cents: number, rate: UsdRate): string =>
  `${Math.round((cents / 100) * rate.uahPerUsd).toLocaleString('uk-UA')} ₴`;

/** The NBU rate the hryvnias are counted at, kept by the backend for the Kyiv day. */
function useUsdRate() {
  return useQuery({
    queryKey: ['services', 'usd-rate'],
    queryFn: () => adminApi.services.usdRate(),
  });
}

/**
 * The money of dollar cents in the currency this device picked: hryvnias at
 * the NBU rate, or the dollars `usd` writes while no rate is known.
 */
export function useMoney(usd: (cents: number) => string): (cents: number) => string {
  const [currency] = useCurrency();
  const rate = useUsdRate().data?.rate;
  return (cents) =>
    currency === 'UAH' && rate !== undefined && rate !== null ? uah(cents, rate) : usd(cents);
}

/** «17 листопада» of a day `YYYY-MM-DD`. */
const dayOf = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('uk-UA', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });

/** What the hryvnias stand on: the NBU rate and its day, or that none is known. */
function RateLine({ tone }: { readonly tone: string }) {
  const rate = useUsdRate();
  if (rate.isPending) {
    return (
      <Loading className="inline-flex">
        <Skeleton className="h-3.5 w-56 rounded-full" />
      </Loading>
    );
  }
  if (rate.data === undefined) return null;
  const known = rate.data.rate;
  if (known === null) {
    return <p className={`text-sm ${tone}`}>Курс НБУ невідомий, суми в доларах.</p>;
  }
  const lastKnown = known.state === 'last-known' ? ' (останній відомий)' : '';
  const value = known.uahPerUsd.toLocaleString('uk-UA', { maximumFractionDigits: 4 });
  return (
    <p className={`text-sm ${tone}`}>
      {`Курс НБУ на ${dayOf(known.on)}${lastKnown}: $1 = ${value} ₴`}
    </p>
  );
}

const CURRENCIES: readonly Currency[] = ['USD', 'UAH'];

/** The USD/UAH switch of «Сервіси», remembered on this device; in hryvnias it names the rate. */
export function CurrencySwitch({
  deep = false,
  rate = true,
}: {
  /** Drawn on a deep card. */
  readonly deep?: boolean;
  /** Whether it names the rate beside itself; else `CurrencyRate` names it elsewhere. */
  readonly rate?: boolean;
}) {
  const [currency, pick] = useCurrency();
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <div
        role="group"
        aria-label="Валюта"
        className={deep ? 'flex gap-0.5 rounded-full bg-white/15 p-1' : 'flex gap-1'}
      >
        {CURRENCIES.map((each) => (
          <Button
            variant="bare"
            key={each}
            type="button"
            className={deep ? DEEP_PILL : PILL}
            aria-pressed={currency === each}
            onClick={() => {
              pick(each);
            }}
          >
            {each}
          </Button>
        ))}
      </div>
      {rate && currency === 'UAH' ? <RateLine tone="text-muted-foreground" /> : null}
    </div>
  );
}

/** The rate line alone, in hryvnias only, for a switch that leaves it out. */
export function CurrencyRate({ tone }: { readonly tone: string }) {
  const [currency] = useCurrency();
  return currency === 'UAH' ? <RateLine tone={tone} /> : null;
}
