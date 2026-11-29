import type { LandingVisits as Visits } from '@slovo/contracts/admin-api';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { landingVisitsQuery } from '../queries';
import { BarList } from './bar-list';

const number = (value: number) => value.toLocaleString('uk-UA');

/** A day `YYYY-MM-DD` as `DD.MM`. */
const shortDay = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}`;

/** A referrer's host as the owner reads it: no `www.`, the empty one a direct visit. */
const referrer = (host: string) => (host === '' ? 'Напряму' : host.replace(/^www\./, ''));

const regions = new Intl.DisplayNames(['uk'], { type: 'region' });
/** A country's ISO code by its Ukrainian name, or the code when it names none. */
const country = (code: string) => {
  try {
    return regions.of(code) ?? code;
  } catch {
    return code;
  }
};

/** The card's frame: its title and what it holds. */
const Card = ({ children }: { readonly children: ReactNode }) => (
  <section
    aria-label="Лендинг"
    className="flex flex-col gap-4 rounded-2xl bg-surface px-[18px] py-4 shadow-panel"
  >
    <h2 className="font-display text-[13px] font-medium">Лендинг</h2>
    {children}
  </section>
);

/** One total of the card: its name and the number. */
const Total = ({ label, value }: { readonly label: string; readonly value: number }) => (
  <li className="flex flex-col gap-1">
    <span className="text-sm text-muted-foreground">{label}</span>
    <span className="font-display text-2xl font-semibold tabular-nums">{number(value)}</span>
  </li>
);

function Ready({ visits }: { readonly visits: Extract<Visits, { state: 'ready' }> }) {
  return (
    <>
      <ul aria-label="Лендинг за період" className="grid gap-4 md:grid-cols-2">
        <Total label="Відвідини" value={visits.visits} />
        <Total label="Перегляди сторінок" value={visits.pageViews} />
      </ul>
      <div className="grid gap-4 md:grid-cols-2">
        <BarList label="Відвідини за днями" rows={visits.visitsByDay} keyLabel={shortDay} />
        <BarList label="Сторінки" rows={visits.pages} note="Число в рядку: перегляди" />
        <BarList label="Звідки приходять" rows={visits.referrers} keyLabel={referrer} />
        <BarList label="Країни відвідувачів" rows={visits.countries} keyLabel={country} />
      </div>
      <p className="text-xs text-muted-foreground">
        Cloudflare Web Analytics, без ботів. Дні за UTC; фільтр видання тут не діє.
      </p>
    </>
  );
}

/**
 * «Лендинг»: the landing site's visits over the period from Cloudflare Web
 * Analytics, read by the backend; the token never reaches the admin.
 */
export function LandingVisits({ days }: { readonly days: { from: string; to: string } }) {
  const visits = useQuery(landingVisitsQuery(days));
  const data = visits.data;
  return (
    <Card>
      {visits.isPending && <p className="text-sm text-muted-foreground">Завантаження…</p>}
      {visits.isError && <p className="text-sm text-destructive">Лендинг недоступний</p>}
      {data?.state === 'off' && (
        <p role="status" className="text-sm text-muted-foreground">
          Джерело не налаштовано: на бекенді не задано CLOUDFLARE_ANALYTICS_TOKEN і
          CLOUDFLARE_ACCOUNT_ID.
        </p>
      )}
      {data?.state === 'unavailable' && (
        <p className="text-sm text-destructive">Cloudflare недоступний</p>
      )}
      {data?.state === 'ready' && <Ready visits={data} />}
    </Card>
  );
}
