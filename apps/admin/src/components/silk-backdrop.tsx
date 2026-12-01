import { useEffect, useRef } from 'react';

/**
 * The silk backdrop of the design behind every page and the sign-in. Its layers drift a
 * little with the scroll and the pointer, each at its own depth (styles.css);
 * with reduced motion they stay put.
 */
export function SilkBackdrop() {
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
