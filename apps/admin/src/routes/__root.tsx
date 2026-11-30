import { createRootRoute, Link, Outlet, useLocation } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';

import { AccountMenu } from '../components/account-menu';
import { SignIn } from '../components/sign-in';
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

/**
 * The silk backdrop of the design behind every page. Its layers drift a
 * little with the scroll and the pointer, each at its own depth (styles.css);
 * with reduced motion they stay put.
 */
function SilkBackdrop() {
  const backdrop = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = backdrop.current;
    if (element === null || typeof window.matchMedia !== 'function') return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    let frame = 0;
    let pointer = { x: 0, y: 0 };
    const paint = () => {
      frame = 0;
      element.style.setProperty('--scroll', String(Math.round(window.scrollY)));
      element.style.setProperty('--px', pointer.x.toFixed(3));
      element.style.setProperty('--py', pointer.y.toFixed(3));
    };
    const schedule = () => {
      if (frame === 0) frame = requestAnimationFrame(paint);
    };
    const onPointer = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      pointer = {
        x: event.clientX / window.innerWidth - 0.5,
        y: event.clientY / window.innerHeight - 0.5,
      };
      schedule();
    };
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('pointermove', onPointer, { passive: true });
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('pointermove', onPointer);
      cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <div ref={backdrop} aria-hidden className="silk-backdrop">
      <div className="silk-ribbon-1" />
      <div className="silk-ribbon-2" />
      <div className="silk-sphere-violet" />
      <div className="silk-sphere-peach" />
      <div className="silk-sphere-sky" />
    </div>
  );
}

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
        section.period === true ? (
          <PeriodSegment />
        ) : section.path === '/content' ? (
          <ContentTabs />
        ) : section.path === '/switches' ? (
          <SwitchesTabs />
        ) : section.path === '/security' ? (
          <Link
            to="/sessions"
            className="silk-card rounded-[16px] px-4 py-2.5 text-[13px] font-semibold text-foreground no-underline hover:brightness-105"
          >
            Мої сесії
          </Link>
        ) : undefined
      }
    />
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
    <div className="admin-page relative min-h-screen font-sans text-foreground">
      <SilkBackdrop />
      <div className="relative z-[1] mx-auto flex max-w-[1400px] flex-col gap-[22px] px-7 pt-5 pb-12 max-[760px]:gap-3.5 max-[760px]:px-3 max-[760px]:pt-2.5 max-[760px]:pb-14">
        <TopBar
          role={admin.role}
          account={<AccountMenu admin={admin} theme={theme} setTheme={setTheme} />}
        />
        <PageHero info={heroInfo} />
        <main className="flex flex-col gap-[18px]">
          <HeroInfoContext value={setHeroInfo}>
            <Outlet />
          </HeroInfoContext>
        </main>
      </div>
    </div>
  );
}
