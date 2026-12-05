import type { LandingVisits as Visits } from '@slovo/contracts/admin-api';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { formatReadTime } from '../format';
import { landingVisitsQuery } from '../queries';
import { DayArea } from './analytics-charts';
import { BarList } from './bar-list';
import { Panel } from './panel';
import { Loading, SkeletonBody } from './ui/skeleton';
import { ReadersOffNote } from './readers-off-note';

const number = (value: number) => value.toLocaleString('uk-UA');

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
    className="silk-card silk-rise flex flex-col gap-[18px] rounded-[32px] p-6 max-[760px]:rounded-[22px] max-[760px]:p-4"
  >
    <div className="flex flex-wrap items-center justify-between gap-2.5">
      <h2 className="font-display text-lg font-semibold">Лендинг</h2>
      <span className="rounded-full bg-row px-[11px] py-[5px] text-xs font-medium text-muted-foreground">
        Cloudflare Web Analytics
      </span>
    </div>
    {children}
  </section>
);

/** One total of the card: its name and the number. */
const Total = ({
  label,
  value,
  deep = false,
}: {
  readonly label: string;
  readonly value: number;
  readonly deep?: boolean;
}) => (
  <li className={`flex flex-col gap-1 rounded-[22px] p-[18px] ${deep ? 'silk-deep' : 'bg-row'}`}>
    <span className={`text-[13px] font-medium ${deep ? 'text-[#e4deff]' : 'text-label'}`}>
      {label}
    </span>
    <span className="font-display text-[40px] leading-none font-bold tabular-nums">
      {number(value)}
    </span>
  </li>
);

function Ready({ visits }: { readonly visits: Extract<Visits, { state: 'ready' }> }) {
  return (
    <>
      <div className="grid grid-cols-[minmax(220px,1fr)_minmax(0,2.4fr)] gap-[18px] max-[760px]:grid-cols-1">
        <ul aria-label="Лендинг за період" className="flex flex-col gap-3">
          <Total label="Відвідини" value={visits.visits} deep />
          <Total label="Перегляди сторінок" value={visits.pageViews} />
        </ul>
        <Panel label="Відвідини за днями" tone="inner">
          <DayArea rows={visits.visitsByDay} gradient="spectrum" height={150} />
        </Panel>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(260px,100%),1fr))] gap-3.5">
        <BarList
          label="Сторінки"
          tone="inner"
          mono
          rows={visits.pages}
          note="Число в рядку: перегляди"
        />
        <BarList
          label="Звідки приходять"
          tone="inner"
          gradient="sky"
          rows={visits.referrers}
          keyLabel={referrer}
        />
        <BarList
          label="Країни відвідувачів"
          tone="inner"
          gradient="sun"
          rows={visits.countries}
          keyLabel={country}
        />
      </div>
      <p className="text-xs text-subtle">
        Cloudflare Web Analytics, без ботів. Дні за UTC; фільтр видання тут не діє. Останні дані за{' '}
        {formatReadTime(visits.fetchedAt)}.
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
      {visits.isPending && (
        <Loading className="grid grid-cols-[minmax(220px,1fr)_minmax(0,2.4fr)] gap-[18px] max-[760px]:grid-cols-1">
          <SkeletonBody shape="figure" />
          <SkeletonBody shape="bars" />
        </Loading>
      )}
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
      <ReadersOffNote />
    </Card>
  );
}
