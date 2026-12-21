/**
 * Parts of a page rise into place once, as the reader scrolls to them
 * (global.css `[data-rise]`):
 *
 * - on the landing, each section's parts below the first screen;
 * - on every page, the headings and words marked `data-appear` below the
 *   first screen. Those in view already rise in on load by CSS alone.
 *
 * Only the parts below the first screen are hidden, and only by this script
 * with motion allowed, so nothing stays hidden without it. The client router
 * keeps this script for the visit: the parts are set up each time a page
 * shows, and the watch ends when the reader leaves it.
 */
export function startRise() {
  document.addEventListener('astro:page-load', rise);
}

function rise() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window))
    return;
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting || !(entry.target instanceof HTMLElement)) continue;
        observer.unobserve(entry.target);
        entry.target.dataset['rise'] = 'shown';
      }
    },
    { rootMargin: '0px 0px -8% 0px' },
  );
  const below = (part: Element): part is HTMLElement =>
    part instanceof HTMLElement && part.getBoundingClientRect().top >= innerHeight;
  const hide = (part: HTMLElement, step: number) => {
    part.dataset['rise'] = 'hidden';
    part.style.setProperty('--rise-i', String(step));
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
  };
  if (document.querySelector('main#top') !== null)
    for (const section of document.querySelectorAll('main > section:not(:first-child)'))
      [...section.children].forEach((part, i) => {
        if (below(part) && !part.matches('[data-sky-layer]')) hide(part, Math.min(i, 3));
      });
  // A heading inside a part that rises already rises with it.
  for (const part of document.querySelectorAll('[data-appear]'))
    if (below(part) && part.closest('[data-rise]') === null) hide(part, 0);
  document.addEventListener(
    'astro:before-swap',
    () => {
      observer.disconnect();
    },
    { once: true },
  );
}
