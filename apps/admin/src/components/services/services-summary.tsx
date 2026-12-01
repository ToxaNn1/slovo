import { nearLimit, type Service } from '@slovo/contracts/admin-api';

import { cssGradient, Donut, type Gradient, GRADIENTS, Meter } from '../charts';
import { Panel } from '../panel';
import type { UsageById } from './canvas';
import { AddService } from './service-money';
import { usd, useMoney } from './service-currency';
import { labelOf, limitsOf, percentOf } from './usage';

const PALETTE: readonly Gradient[] = ['violet', 'sky', 'gray', 'sun', 'mint', 'peach', 'rose'];
const gradientAt = (index: number): Gradient => PALETTE[index % PALETTE.length] ?? 'violet';

/** The limits shown at most, the fullest first. */
const LIMITS_SHOWN = 4;

/** What the month's costs are made of: a donut of the Services with a price, each with its price. */
export function CostShares({
  services,
  totalUsdCents,
}: {
  readonly services: readonly Service[];
  readonly totalUsdCents: number;
}) {
  const shown = useMoney(usd);
  const priced = services
    .flatMap((service) =>
      service.monthlyPriceUsdCents === null
        ? []
        : [{ name: service.name, cents: service.monthlyPriceUsdCents }],
    )
    .sort((a, b) => b.cents - a.cents);
  return (
    <Panel label="З чого складаються">
      {priced.length === 0 ? (
        <p data-empty className="text-sm text-muted-foreground">
          Жоден сервіс ще не має ціни.
        </p>
      ) : (
        <div className="grid grid-cols-[120px_minmax(0,1fr)] items-center gap-[18px]">
          <Donut
            size={120}
            slices={priced.map(({ name, cents }, index) => ({
              name,
              value: Math.max(cents, 1),
              color: GRADIENTS[gradientAt(index)][1],
            }))}
          >
            <span className="font-display text-base font-bold">{shown(totalUsdCents)}</span>
          </Donut>
          <ul className="flex min-w-0 flex-col gap-2">
            {priced.map(({ name, cents }, index) => (
              <li key={name} className="flex justify-between gap-2.5 text-[12.5px] font-medium">
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden
                    className="size-2.5 flex-none rounded-[4px]"
                    style={{ background: cssGradient(gradientAt(index)) }}
                  />
                  <span className="truncate">{name}</span>
                </span>
                <span className="font-mono text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                  {shown(cents)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  );
}

/** The fullest limits of every Service, those at 90 % or more counted, and «Додати сервіс». */
export function LimitsAtRisk({
  services,
  usage,
}: {
  readonly services: readonly Service[];
  readonly usage: UsageById;
}) {
  const limits = services
    .flatMap((service) => {
      const read = usage.get(service.id);
      return read === undefined
        ? []
        : limitsOf(read).map((limit) => ({ service: service.name, limit }));
    })
    .sort((a, b) => b.limit.used / b.limit.limit - a.limit.used / a.limit.limit);
  const near = limits.filter(({ limit }) => nearLimit(limit)).length;
  return (
    <Panel
      label="Ліміти під загрозою"
      meta={
        near === 0 ? undefined : (
          <span className="rounded-full bg-warn-soft px-2.5 py-1 text-[11px] font-semibold text-warn">
            {`${String(near)} ≥ 90%`}
          </span>
        )
      }
    >
      <div className="flex flex-col gap-3">
        {limits.length === 0 ? (
          <p className="text-sm text-muted-foreground">Провайдери ще не повідомили про ліміти.</p>
        ) : (
          <ul className="flex flex-col gap-2.5">
            {limits.slice(0, LIMITS_SHOWN).map(({ service, limit }) => (
              <li key={`${service}-${limit.name}`} className="flex flex-col gap-1">
                <span className="flex justify-between gap-2 text-xs font-medium">
                  <span className="truncate">
                    {service} · {labelOf(limit.name)}
                  </span>
                  <span
                    className={`font-mono text-[11px] tabular-nums ${nearLimit(limit) ? 'text-warn' : 'text-subtle'}`}
                  >
                    {percentOf(limit)}%
                  </span>
                </span>
                <Meter
                  percent={percentOf(limit)}
                  gradient={nearLimit(limit) ? 'sun' : 'mint'}
                  label={`${service} · ${labelOf(limit.name)}`}
                />
              </li>
            ))}
          </ul>
        )}
        <AddService />
      </div>
    </Panel>
  );
}
