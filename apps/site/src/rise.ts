/**
 * Parts of a page rise into place once, as the reader scrolls to them
 * (global.css `[data-rise]`):
 *
 * - in a `<main data-rise-page>` (the landing, a Word's page) and its footer,
 *   every block of text, card and picture on its own;
 * - everywhere else, the headings and words marked `data-appear`.
 *
 * Only the parts below the first screen are hidden, and only by this script
 * with motion allowed, so nothing stays hidden without it. The client router
 * keeps this script for the visit: the parts are set up each time a page
 * shows, and the watch ends when the reader leaves it.
 */
export function startRise() {
  document.addEventListener('astro:page-load', rise);
}

/** What rises whole. */
const BLOCK = 'h1, h2, h3, p, li, figure, details, .glass, [data-appear]';
/** What never rises: decoration, the sky's canvases and the tiles, which have a motion of their own. */
const STILL =
  '.pointer-events-none, [data-sky-layer], [data-tiles], [data-tiles-meaning], script, style, template';

/**
 * The parts of `element` that rise, each on its own. A card taller than half
 * the screen comes in before its foot is seen, so the blocks in it rise too.
 */
function partsOf(element: Element): HTMLElement[] {
  if (!(element instanceof HTMLElement) || element.matches(STILL)) return [];
  const inside = () => [...element.children].flatMap(partsOf);
  if (element.matches(BLOCK)) {
    const tall = element.matches('.glass') && element.offsetHeight > innerHeight / 2;
    return tall ? [element, ...inside()] : [element];
  }
  return element.querySelector(BLOCK) === null && element.localName !== 'astro-island'
    ? [element]
    : inside();
}

function rise() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window))
    return;
  // A part rises once it is a sixth of the screen up, clear of Safari's
  // floating bar. One the reader has flown past counts as reached, so nothing
  // above is ever blank.
  const observer = new IntersectionObserver(
    (entries) => {
      const reached = entries.filter((entry) => entry.isIntersecting);
      reached.forEach(({ target }, i) => {
        if (!(target instanceof HTMLElement)) return;
        observer.unobserve(target);
        target.style.setProperty('--rise-i', String(Math.min(i, 3)));
        target.dataset['rise'] = 'shown';
      });
    },
    { rootMargin: '1000000px 0px -16% 0px' },
  );
  const page = document.querySelector('main[data-rise-page]');
  const roots =
    page === null ? [] : [...page.children, ...document.querySelectorAll('body > footer')];
  const parts = new Set([
    // The landing's first section is its first screen, with a motion of its own.
    ...roots.filter((root) => !root.matches('#top > :first-child')).flatMap(partsOf),
    ...[...document.querySelectorAll<HTMLElement>('[data-appear]')].filter(
      (word) => word.closest('main[data-rise-page]') === null,
    ),
  ]);
  // Every place is read before any part is hidden, so the page is laid out once.
  const below = [...parts].filter((part) => part.getBoundingClientRect().top >= innerHeight);
  for (const part of below) {
    part.dataset['rise'] = 'hidden';
    part.addEventListener('transitionend', function settle(event) {
      if (
        event.target !== part ||
        event.propertyName !== 'translate' ||
        part.dataset['rise'] !== 'shown'
      )
        return;
      part.removeEventListener('transitionend', settle);
      delete part.dataset['rise'];
      part.style.removeProperty('--rise-i');
    });
    observer.observe(part);
  }
  document.addEventListener(
    'astro:before-swap',
    () => {
      observer.disconnect();
    },
    { once: true },
  );
}
