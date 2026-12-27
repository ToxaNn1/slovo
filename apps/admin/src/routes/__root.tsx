import { createRootRoute, Link, Outlet, useLocation } from '@tanstack/react-router';
import { useState } from 'react';

import { AccountMenu } from '../components/account-menu';
import { SignIn } from '../components/sign-in';
import { SilkBackdrop } from '../components/silk-backdrop';
import { ContentTabs, Hero, PeriodSegment, SwitchesTabs, TopBar } from '../components/top-bar';
import { useEditionLabel } from '../components/use-edition-label';
import { Button } from '../components/ui/button';
import { FiltersSchema } from '../filters';
import { type HeroInfo, HeroInfoContext } from '../hero-info';
import { sectionOf } from '../sections';
import { useSession } from '../session';
import { useTheme } from '../theme';

export const Route = createRootRoute({
  validateSearch: (search) => FiltersSchema.parse(search),
  component: Layout,
});

/** The page's hero from its section; «Мої сесії» is off the header's sections. */
function PageHero({ info }: { readonly info: HeroInfo }) {
  const { pathname } = useLocation();
  const edition = useEditionLabel();
  const section = sectionOf(pathname);
  if (section === undefined) return <Hero title="Мої сесії" subtitle="" />;
  const subtitle = section.subtitle(edition);
  return (
    <Hero
      title={section.title}
      hero={section.hero}
      subtitle={info.note === undefined ? subtitle : `${subtitle} · ${info.note}`}
      {...(info.status === undefined ? {} : { status: `${info.status} · ${section.title}` })}
      aside={
        section.path === '/security' ? (
          // The period counts only Безпека's own page; a reader's or an Account's page is all time.
          pathname === '/security' ? (
            <div className="flex flex-wrap items-center gap-2">
              <PeriodSegment />
              <SessionsLink />
            </div>
          ) : (
            <SessionsLink />
          )
        ) : section.period === true ? (
          <PeriodSegment />
        ) : section.path === '/content' ? (
          <ContentTabs />
        ) : section.path === '/switches' ? (
          <SwitchesTabs />
        ) : undefined
      }
    />
  );
}

/** «Мої сесії», the signed-in Admin's own sessions, off Безпека. */
function SessionsLink() {
  return (
    <Link
      to="/sessions"
      className="silk-card rounded-[16px] px-4 py-2.5 text-[13px] font-semibold text-foreground no-underline hover:brightness-105"
    >
      Мої сесії
    </Link>
  );
}

/**
 * The admin of a signed-in Admin user; the sign-in without a session; a
 * retry when the backend fails to answer who is signed in. One layout from a
 * desk to a phone: the header wraps its sections onto their own row.
 */
function Layout() {
  const [theme, setTheme] = useTheme();
  const session = useSession();
  const [heroInfo, setHeroInfo] = useState<HeroInfo>({});
  if (session.kind === 'pending') return null;
  if (session.kind === 'signed-out') return <SignIn />;
  if (session.kind === 'failed') {
    return (
      <main className="admin-page flex min-h-screen flex-col items-center justify-center gap-4 p-4 font-sans text-foreground">
        <p role="alert" className="text-sm text-destructive">
          Не вдалося. Спробуйте ще раз.
        </p>
        <Button variant="secondary" onClick={session.retry}>
          Спробувати ще раз
        </Button>
      </main>
    );
  }
  const { admin } = session;
  return (
    // Another Admin user gets pages of their own, never the open ones of the one before.
    <div key={admin.email} className="admin-page relative min-h-screen font-sans text-foreground">
      <SilkBackdrop />
      <div className="relative z-[1] mx-auto flex max-w-[1400px] flex-col gap-[22px] px-7 pt-5 pb-12 max-[760px]:gap-3.5 max-[760px]:px-3 max-[760px]:pt-2.5 max-[760px]:pb-14">
        <TopBar
          role={admin.role}
          account={<AccountMenu admin={admin} theme={theme} setTheme={setTheme} />}
        />
        <PageHero info={heroInfo} />
        <main className="flex flex-col gap-[18px] [view-transition-name:admin-page]">
          <HeroInfoContext value={setHeroInfo}>
            <Outlet />
          </HeroInfoContext>
        </main>
      </div>
    </div>
  );
}
