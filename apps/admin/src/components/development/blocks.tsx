import type {
  Development,
  EasBuild,
  MainCi,
  Milestone,
  RecentCiRun,
} from '@slovo/contracts/admin-api';
import type { ReactNode } from 'react';

import { countText } from '../../count';
import { formatReadTime } from '../../format';
import {
  Columns,
  cssGradient,
  Donut,
  GRADIENTS,
  type Gradient,
  Ring,
  Segments,
  Stack,
} from '../charts';

type GitHubRead = Extract<Development['github'], { state: 'ok' }>;
type EasRead = Extract<Development['eas'], { state: 'ok' }>;

const kyivDate = (iso: string) =>
  new Date(iso).toLocaleDateString('uk-UA', { timeZone: 'Europe/Kyiv', dateStyle: 'medium' });

/** One block of Розробка: a glass card with its title and, on the right, a badge. */
function Block({
  title,
  badge,
  className = '',
  children,
}: {
  readonly title: string;
  readonly badge?: ReactNode;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  const id = `block-${title.replace(/\s+/g, '-')}`;
  return (
    <section
      aria-labelledby={id}
      className={`silk-card silk-rise flex min-w-0 flex-col gap-3.5 rounded-[28px] p-[22px] max-[760px]:rounded-[22px] max-[760px]:p-4 ${className}`}
    >
      <header className="flex items-center justify-between gap-3">
        <h3 id={id} className="font-display text-base font-semibold">
          {title}
        </h3>
        {badge}
      </header>
      {children}
    </section>
  );
}

const Quiet = ({ children }: { readonly children: ReactNode }) => (
  <p className="text-sm text-muted-foreground">{children}</p>
);

/** A source's group: its name, the time of its data and its blocks, or that it is unavailable. */
export function Source({
  name,
  read,
  children,
}: {
  readonly name: 'GitHub' | 'EAS';
  readonly read: Development['github'] | Development['eas'];
  readonly children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex items-baseline justify-between gap-4 px-1">
        <h2 className="font-display text-2xl font-bold">{name}</h2>
        {read.state === 'ok' && (
          <p className="flex gap-2 text-xs font-medium text-label">
            <span>Останні дані за {formatReadTime(read.fetchedAt)}</span>
            {read.stale ? <span className="text-warn">застаріло</span> : null}
          </p>
        )}
      </div>
      {read.state === 'ok' ? (
        children
      ) : (
        <div
          role="status"
          className="silk-card flex flex-col items-start gap-1.5 rounded-[28px] p-[22px]"
        >
          <p className="font-medium text-destructive">{name} недоступний</p>
        </div>
      )}
    </div>
  );
}

/** A status pill with its dot. */
function Pill({
  tone,
  href,
  children,
}: {
  readonly tone: 'ok' | 'bad' | 'warn' | 'off';
  readonly href?: string;
  readonly children: ReactNode;
}) {
  const look = {
    ok: 'bg-ok-soft text-ok',
    bad: 'bg-destructive-soft text-destructive',
    warn: 'bg-warn-soft text-warn',
    off: 'bg-row text-muted-foreground',
  }[tone];
  const className = `inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold whitespace-nowrap ${look}`;
  const body = (
    <>
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {children}
    </>
  );
  return href === undefined ? (
    <span className={className}>{body}</span>
  ) : (
    <a href={href} className={`${className} hover:underline`}>
      {body}
    </a>
  );
}

const CI_LABEL = { success: 'успішно', failure: 'впав', pending: 'триває' } as const;
const CI_TONE = { success: 'ok', failure: 'bad', pending: 'warn' } as const;

/** The state of the newest run on `main`, and when it ended. */
function MainCiState({ ci }: { readonly ci: MainCi }) {
  if (ci.state === 'none') return <Quiet>Запусків ще не було</Quiet>;
  return (
    <p className="flex items-center gap-3 text-sm">
      <Pill tone={CI_TONE[ci.state]} href={ci.url}>
        {CI_LABEL[ci.state]}
      </Pill>
      {ci.state !== 'pending' && (
        <span className="text-muted-foreground">{kyivDate(ci.finishedAt)}</span>
      )}
    </p>
  );
}

const CI_GRADIENT = { success: 'mint', failure: 'rose', pending: 'sun' } as const;

/** «Останні 20 запусків», with the Ukrainian plural for fewer runs. */
function recentRunsTitle(count: number) {
  if (count === 1) return 'Останній запуск';
  return count < 5 ? `Останні ${String(count)} запуски` : `Останні ${String(count)} запусків`;
}

/**
 * The recent runs on `main`: a square of each, oldest on the left, then a donut
 * of how they ended with the share of green ones inside.
 */
function RecentCi({ runs }: { readonly runs: readonly RecentCiRun[] }) {
  if (runs.length === 0) return null;
  const title = recentRunsTitle(runs.length);
  const counts = (['success', 'failure', 'pending'] as const)
    .map((state) => ({ state, count: runs.filter((run) => run.state === state).length }))
    .filter(({ count }) => count > 0);
  const green = runs.filter((run) => run.state === 'success').length;
  return (
    <>
      <span className="text-xs text-muted-foreground">{title}</span>
      <ol
        aria-label={title}
        className="grid h-[42px] gap-1"
        style={{ gridTemplateColumns: `repeat(${String(runs.length)}, minmax(0, 1fr))` }}
      >
        {runs.toReversed().map((run) => (
          <li key={run.url} className="flex">
            <a
              href={run.url}
              aria-label={CI_LABEL[run.state]}
              className="flex-1 rounded-md transition-opacity hover:opacity-80"
              style={{ background: cssGradient(CI_GRADIENT[run.state], 180) }}
            />
          </li>
        ))}
      </ol>
      <div className="mt-1.5 grid grid-cols-[110px_minmax(0,1fr)] items-center gap-4">
        <Donut
          size={110}
          slices={counts.map(({ state, count }) => ({
            name: CI_LABEL[state],
            value: count,
            color: GRADIENTS[CI_GRADIENT[state]][1],
          }))}
        >
          <span className="font-display text-xl font-bold">
            {Math.round((green / runs.length) * 100)}%
          </span>
        </Donut>
        <p className="flex flex-col gap-2 text-[13px] font-medium">
          {counts.map(({ state, count }) => (
            <span key={state} className="flex items-center gap-2">
              <span
                aria-hidden
                className="size-2.5 rounded"
                style={{ background: cssGradient(CI_GRADIENT[state]) }}
              />
              {CI_LABEL[state]} · {count}
            </span>
          ))}
        </p>
      </div>
    </>
  );
}

/** A milestone's version, `0.7` of `0.7 Backend`. */
const versionOf = (title: string) => title.split(/\s/, 1)[0] ?? title;

function Versions({ milestones }: { readonly milestones: readonly Milestone[] }) {
  if (milestones.length === 0) return <Quiet>Версій ще немає</Quiet>;
  return (
    <ul className="flex flex-col gap-4">
      {milestones.map(({ title, open, closed }) => {
        const total = open + closed;
        const share = total === 0 ? 0 : Math.round((closed / total) * 100);
        const done = total > 0 && open === 0;
        return (
          <li
            key={title}
            aria-label={title}
            className="grid grid-cols-[46px_minmax(0,1fr)] items-center gap-3.5"
          >
            <div aria-hidden className="relative grid size-[46px] place-items-center">
              <div className="absolute inset-0">
                <Ring percent={share} gradient={done ? 'mint' : 'spectrum'} size={46} />
              </div>
              <span className="relative font-mono text-[10px] font-semibold">
                {versionOf(title)}
              </span>
            </div>
            <div className="flex min-w-0 flex-col gap-2">
              <span className="flex justify-between gap-2 text-[13px]">
                <span className="font-semibold">{title}</span>
                <span className="font-mono text-xs text-muted-foreground">
                  {closed} з {total}
                </span>
              </span>
              {/* One segment a task, up to 24; a longer milestone fills them by share. */}
              <Segments
                on={total <= 24 ? closed : Math.round((share / 100) * 24)}
                of={Math.min(Math.max(total, 1), 24)}
                gradient={done ? 'mint' : 'spectrum'}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** The gradients of the pull requests' authors, in turn. */
const AUTHOR_GRADIENTS: readonly Gradient[] = ['violet', 'sky', 'peach', 'mint', 'sun'];

function PullRequests({ pulls }: { readonly pulls: GitHubRead['pullRequests'] }) {
  if (pulls.length === 0) return <Quiet>Відкритих pull requests немає</Quiet>;
  const authors = [...new Set(pulls.map((pull) => pull.author))];
  const gradientOf = (author: string): Gradient =>
    AUTHOR_GRADIENTS[authors.indexOf(author) % AUTHOR_GRADIENTS.length] ?? 'violet';
  return (
    <div className="flex min-h-0 flex-col gap-3">
      <Stack
        parts={authors.map((author) => ({
          label: author,
          value: pulls.filter((pull) => pull.author === author).length,
          gradient: gradientOf(author),
        }))}
      />
      <p className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-muted-foreground">
        {authors.map((author) => (
          <span key={author}>
            {author} · {pulls.filter((pull) => pull.author === author).length}
          </span>
        ))}
      </p>
      <ul className="silk-scroll flex max-h-[360px] flex-col gap-2">
        {pulls.map((pull) => (
          <li
            key={pull.number}
            className="flex items-center gap-3 rounded-[18px] bg-row px-3.5 py-2.5"
          >
            <span
              aria-hidden
              className="grid size-8 flex-none place-items-center rounded-[10px] font-display text-xs font-bold text-white uppercase"
              style={{ background: cssGradient(gradientOf(pull.author), 135) }}
            >
              {pull.author.slice(0, 1)}
            </span>
            <span className="flex min-w-0 flex-col">
              <a href={pull.url} className="truncate text-[13px] font-semibold hover:underline">
                {pull.title}
              </a>
              <span className="font-mono text-[10.5px] text-subtle">
                #{pull.number} · {pull.author}
                {pull.draft ? ' · чернетка' : ''}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The EAS build profiles that ship to the stores; each has the release channel of its name. */
const STORE_PROFILES: ReadonlySet<string> = new Set(['production', 'beta']);
/** How many store builds «Релізи» lists when GitHub has no releases. */
const STORE_BUILDS = 5;

/** A release's dot on the line, the newest in violet, and the line down to the next. */
function ReleaseDot({ newest, last }: { readonly newest: boolean; readonly last: boolean }) {
  return (
    <>
      {!last && (
        <span
          aria-hidden
          className="absolute top-[22px] left-[5px] h-[calc(100%-12px)] w-px bg-grid-line"
        />
      )}
      <span
        aria-hidden
        className="relative size-[11px] flex-none rounded-full"
        style={{ background: newest ? cssGradient('violet', 135) : 'var(--grid-line)' }}
      />
    </>
  );
}

/**
 * GitHub's releases; without any (the app ships through EAS to TestFlight and
 * the App Store), the newest store builds of EAS, or where to find them.
 */
function Releases({
  releases,
  builds,
}: {
  readonly releases: GitHubRead['releases'];
  readonly builds: readonly EasBuild[] | undefined;
}) {
  if (releases.length === 0) {
    const store = (builds ?? [])
      .filter((build) => STORE_PROFILES.has(build.profile))
      .slice(0, STORE_BUILDS);
    if (store.length === 0) return <Quiet>Релізів на GitHub немає; збірки — у розділі EAS</Quiet>;
    return (
      <div className="flex flex-col gap-2">
        <p className="text-xs text-label">Релізів на GitHub немає; збірки EAS для магазинів:</p>
        <ol aria-label="Збірки для магазинів" className="flex flex-col">
          {store.map((build, index) => {
            const state = stateOf(build.status);
            return (
              <li
                key={build.id}
                className="relative flex items-center justify-between gap-3 py-1.5"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <ReleaseDot newest={index === 0} last={index === store.length - 1} />
                  <span className="flex min-w-0 flex-col">
                    <span className="font-mono text-[13px] font-semibold">
                      {buildVersionOf(build)}
                    </span>
                    <span className="truncate text-[11px] text-subtle">
                      {build.platform === 'ios' ? 'iOS' : 'Android'} · канал {build.profile} ·{' '}
                      {kyivDate(build.createdAt)}
                    </span>
                  </span>
                </span>
                <Pill tone={state.tone} href={build.url}>
                  {state.label}
                </Pill>
              </li>
            );
          })}
        </ol>
      </div>
    );
  }
  return (
    <ol className="flex flex-col">
      {releases.map((release, index) => (
        <li key={release.tag} className="relative flex items-center justify-between gap-3 py-1.5">
          <span className="flex items-center gap-3">
            <ReleaseDot newest={index === 0} last={index === releases.length - 1} />
            <a
              href={release.url}
              className="font-mono text-[13px] font-semibold text-[#6a45e8] hover:underline dark:text-[#c4b5fd]"
            >
              {release.tag}
            </a>
          </span>
          <span className="text-xs text-muted-foreground">{kyivDate(release.publishedAt)}</span>
        </li>
      ))}
    </ol>
  );
}

/** The GitHub blocks: pull requests, CI on `main`, the version progress and releases. */
export function GitHubBlocks({
  read,
  builds,
}: {
  readonly read: GitHubRead;
  /** EAS's newest builds, when EAS answered: «Релізи» lists the store builds among them. */
  readonly builds?: readonly EasBuild[];
}) {
  // A block with nothing to show keeps to its content's height, its row aligned at the top.
  const quiet = (empty: boolean) => (empty ? 'self-start' : '');
  return (
    <div className="grid gap-[18px] min-[760px]:grid-cols-2 min-[1100px]:grid-cols-3">
      <Block
        title="Pull requests"
        className={quiet(read.pullRequests.length === 0)}
        badge={
          read.pullRequests.length === 0 ? undefined : (
            <span className="rounded-lg bg-row px-2 py-[3px] font-mono text-[11px] text-[#6a45e8] dark:text-[#c4b5fd]">
              {countText(read.pullRequests.length, {
                one: 'відкритий',
                few: 'відкриті',
                many: 'відкритих',
              })}
            </span>
          )
        }
      >
        <PullRequests pulls={read.pullRequests} />
      </Block>
      <Block title="CI на main" badge={<MainCiState ci={read.mainCi} />}>
        <RecentCi runs={read.recentCi} />
      </Block>
      <Block title="Прогрес версій" className={quiet(read.milestones.length === 0)}>
        <Versions milestones={read.milestones} />
      </Block>
      <Block title="Релізи" className="self-start">
        <Releases releases={read.releases} builds={builds} />
      </Block>
    </div>
  );
}

const BUILD_STATES = [
  { status: 'finished', label: 'готова', tone: 'ok', gradient: 'mint' },
  { status: 'errored', label: 'впала', tone: 'bad', gradient: 'rose' },
  { status: 'canceled', label: 'скасована', tone: 'off', gradient: 'gray' },
  { status: 'in-progress', label: 'триває', tone: 'warn', gradient: 'sun' },
] as const satisfies readonly {
  status: EasBuild['status'];
  label: string;
  tone: 'ok' | 'bad' | 'warn' | 'off';
  gradient: Gradient;
}[];

const stateOf = (status: EasBuild['status']) =>
  BUILD_STATES.find((state) => state.status === status) ?? BUILD_STATES[0];

const buildVersionOf = ({ appVersion, buildNumber }: EasBuild) =>
  appVersion === null ? '—' : buildNumber === null ? appVersion : `${appVersion} (${buildNumber})`;

/** How the listed builds ended: a donut with their count inside and a line of each state. */
function BuildStates({ builds }: { readonly builds: readonly EasBuild[] }) {
  const counts = BUILD_STATES.map((state) => ({
    ...state,
    count: builds.filter((build) => build.status === state.status).length,
  })).filter((state) => state.count > 0);
  return (
    <Block title="Стан збірок">
      <div className="flex flex-col items-center gap-4">
        <Donut
          size={130}
          slices={counts.map((state) => ({
            name: state.label,
            value: state.count,
            color: GRADIENTS[state.gradient][1],
          }))}
        >
          <span className="flex flex-col leading-none">
            <span className="font-display text-[26px] font-bold">{builds.length}</span>
            <span className="text-[11px] text-muted-foreground">збірок</span>
          </span>
        </Donut>
        <p className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs font-medium">
          {counts.map((state) => (
            <span key={state.status}>
              {state.label} · {state.count}
            </span>
          ))}
        </p>
      </div>
    </Block>
  );
}

/** «25.11» of `2026-11-25`. */
const dayMonth = (date: string) => `${date.slice(8, 10)}.${date.slice(5, 7)}`;

/** The builds started on each of the last days, the busiest day in the warm gradient. */
function BuildsPerDay({ days }: { readonly days: EasRead['buildsPerDay'] }) {
  const busiest = Math.max(0, ...days.map(({ count }) => count));
  return (
    <Block title="Збірки за днями">
      <div
        role="img"
        aria-label={days
          .map(({ date, count }) => `${dayMonth(date)} — ${String(count)}`)
          .join(', ')}
      >
        <Columns
          height={120}
          labels
          columns={days.map(({ date, count }) => ({
            label: dayMonth(date),
            value: count,
            ...(count > 0 && count === busiest ? { accent: 'peach' as const } : {}),
          }))}
        />
      </div>
    </Block>
  );
}

/** The newest EAS builds: how they ended, how many a day, and the table of them. */
export function EasBlock({ read: { builds, buildsPerDay } }: { readonly read: EasRead }) {
  return (
    <div className="grid gap-[18px] min-[1100px]:grid-cols-[360px_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-[18px] min-[1100px]:self-start">
        {builds.length === 0 ? null : <BuildStates builds={builds} />}
        <BuildsPerDay days={buildsPerDay} />
      </div>
      <Block title="Збірки EAS" className={builds.length === 0 ? 'self-start' : ''}>
        {builds.length === 0 ? (
          <Quiet>Збірок ще немає</Quiet>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-y-1.5 text-left text-[13px] max-[760px]:min-w-[560px]">
              <thead className="text-xs text-subtle">
                <tr>
                  <th className="px-2.5 py-1.5 font-medium">Платформа</th>
                  <th className="px-2.5 py-1.5 font-medium">Профіль</th>
                  <th className="px-2.5 py-1.5 font-medium">Версія</th>
                  <th className="px-2.5 py-1.5 font-medium">Стан</th>
                  <th className="px-2.5 py-1.5 font-medium">Створено</th>
                </tr>
              </thead>
              <tbody>
                {builds.map((build) => {
                  const state = stateOf(build.status);
                  return (
                    <tr key={build.id} className="bg-row">
                      <td className="rounded-l-[14px] px-2.5 py-3 font-medium">
                        {build.platform === 'ios' ? 'iOS' : 'Android'}
                      </td>
                      <td className="px-2.5 py-3 font-mono text-xs">{build.profile}</td>
                      <td className="px-2.5 py-3 font-mono text-xs">{buildVersionOf(build)}</td>
                      <td className="px-2.5 py-3">
                        <Pill tone={state.tone} href={build.url}>
                          {state.label}
                        </Pill>
                      </td>
                      <td className="rounded-r-[14px] px-2.5 py-3 text-muted-foreground">
                        {kyivDate(build.createdAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Block>
    </div>
  );
}
