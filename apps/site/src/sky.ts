/**
 * The «Сузір'я» sky the hero began, shared by every section of the site:
 * letters drift like stars over the night and shy away from the pointer. Only
 * the hero gathers its stars into a Word (Hero.astro); a section's sky stays
 * quiet, with two marked parts:
 *
 * - `data-sky-path`: a glowing line joins these elements, drawn as the reader scrolls;
 * - `data-sky-float="depth"`: the element floats with the scroll and the pointer.
 *
 * A reader who asks for less motion sees the still sky. The sky stops off
 * screen and in a hidden tab, and ends when the page swaps away.
 */

export const ALPHABET = 'АБВГҐДЕЄЖЗИІЇЙКЛМНОПРСТУФХЦЧШЩЬЮЯ';
export const rnd = (a: number, b: number) => a + Math.random() * (b - a);
export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
/** A canvas font of the face at the size in px. */
export const font = (face: Face, size: number) => `${face.weight} ${String(size)}px ${face.family}`;
export const letter = () => ALPHABET[(Math.random() * ALPHABET.length) | 0] ?? 'С';

/** The cream of a quiet star; its strength goes in `globalAlpha`. */
export const CREAM = 'rgb(255,244,230)';
const EMBER_STEPS = 12;
/** The warm colours a hero star glows in, gathering into the Word, as it twinkles, made once. */
const EMBERS = Array.from({ length: EMBER_STEPS }, (_, i) => {
  const tw = 0.45 + (0.55 * i) / (EMBER_STEPS - 1);
  return `rgb(255,${String((150 + 60 * tw) | 0)},${String((120 + 50 * tw) | 0)})`;
});
/** The ember colour of a star at its twinkle, 0.45–1; its strength goes in `globalAlpha`. */
export const ember = (tw: number) =>
  EMBERS[Math.round(clamp01((tw - 0.45) / 0.55) * (EMBER_STEPS - 1))] ?? CREAM;

/** The share of the way to its target a star closes in `dt` seconds, at `pull` per 60th of a second. */
export const pullOver = (pull: number, dt: number) => 1 - (1 - pull) ** (dt * 60);

export interface Face {
  weight: string;
  family: string;
}

export interface Box {
  w: number;
  h: number;
  cx: number;
  cy: number;
}

/** The largest size up to the box's height at which the text fits its width. */
export function fontSize(text: string, face: Face, box: { w: number; h: number }) {
  const g = document.createElement('canvas').getContext('2d');
  let size = box.h;
  if (g === null) return size;
  g.font = font(face, size);
  while (g.measureText(text).width > box.w && size > 8) {
    size -= Math.max(1, size * 0.04);
    g.font = font(face, size);
  }
  return size;
}

/** The points of the text drawn in the box, every `step` px: where its stars land. */
export function wordPoints(text: string, face: Face, box: Box, step: number) {
  const size = fontSize(text, face, box);
  const off = document.createElement('canvas');
  off.width = Math.ceil(box.w + step * 2);
  off.height = Math.ceil(size * 1.4);
  const g = off.getContext('2d', { willReadFrequently: true });
  // A box with no room yet (a hidden or zero-height layout) holds no text.
  if (g === null || off.width < 1 || off.height < 1) return { points: [], size };
  g.font = font(face, size);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, off.width / 2, off.height / 2);
  const data = g.getImageData(0, 0, off.width, off.height).data;
  const points: { x: number; y: number }[] = [];
  for (let y = 0; y < off.height; y += step)
    for (let x = 0; x < off.width; x += step)
      if ((data[(y * off.width + x) * 4 + 3] ?? 0) > 128)
        points.push({ x: box.cx - off.width / 2 + x, y: box.cy - off.height / 2 + y });
  return { points, size };
}

/**
 * One animation frame for every sky on the page: each job's `read` runs
 * first, then each `frame`, so no sky measures the page after another moved
 * something on it and the browser lays the page out once a frame.
 */
interface Job {
  read: (() => void) | undefined;
  frame: (dt: number) => void;
  last: number;
}
const jobs = new Set<Job>();
let frameId = 0;
function tick(now: number) {
  frameId = 0;
  for (const job of jobs) job.read?.();
  for (const job of jobs) {
    const dt = Math.max(0, Math.min(0.05, (now - job.last) / 1000));
    job.last = now;
    job.frame(dt);
  }
  if (jobs.size > 0) frameId = requestAnimationFrame(tick);
}

/**
 * Calls `frame` with the seconds since the last one while `target` is on
 * screen and the tab shown, until the page swaps away; `read`, when given,
 * runs before any sky's `frame` and is the only place a frame measures the
 * page. Reduced motion never starts it. Returns a function that starts it
 * again after a pause and the signal that ends with the page.
 */
export function whileSeen(
  target: Element,
  frame: (dt: number) => void,
  still: boolean,
  read?: () => void,
) {
  const controller = new AbortController();
  const job: Job = { read, frame, last: 0 };
  let visible = false;
  const run = () => {
    if (still || !visible || document.hidden || controller.signal.aborted) {
      jobs.delete(job);
      return;
    }
    if (jobs.has(job)) return;
    job.last = performance.now();
    jobs.add(job);
    if (frameId === 0) frameId = requestAnimationFrame(tick);
  };
  const seen = new IntersectionObserver(([entry]) => {
    visible = entry?.isIntersecting ?? true;
    run();
  });
  seen.observe(target);
  document.addEventListener('visibilitychange', run, { signal: controller.signal });
  document.addEventListener(
    'astro:before-swap',
    () => {
      jobs.delete(job);
      seen.disconnect();
      controller.abort();
    },
    { once: true },
  );
  return { run, signal: controller.signal };
}

/** The squared reach, in pixels, of the pointer's push on the sky's letters (about 130 px). */
const PUSH_REACH = 17000;
/** The canvas covers this many screen heights of the section round the screen, not all of it. */
const BAND = 1.5;
/** The most device pixels the canvas holds: a wide screen draws its stars a little softer. */
const MAX_PIXELS = 3_500_000;
/** Seconds between redraws of the quiet sky, which only drifts and twinkles. */
const TWINKLE = 1 / 24;

interface Star {
  x: number;
  y: number;
  hx: number;
  hy: number;
  ch: string;
  /** The drawn size in whole px, which the stars are sorted by, and its canvas font. */
  px: number;
  font: string;
  twinkle: number;
  depth: number;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
const NO_RECT: Rect = { x: 0, y: 0, w: 0, h: 0 };

const ease = (v: number) => 1 - (1 - v) ** 3;
const bySize = (a: Star, b: Star) => a.px - b.px;

/**
 * Runs the sky of the section that holds the canvas until the page swaps
 * away. The quiet sky and the path draw behind the section's content. The
 * canvas covers only a band of the section round the screen and moves with it
 * as the reader scrolls.
 */
export function sky(section: HTMLElement, canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (ctx === null) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const family = getComputedStyle(section).getPropertyValue('--font-word').trim() || 'sans-serif';
  const path = [...section.querySelectorAll<HTMLElement>('[data-sky-path]')];
  const floats = [...section.querySelectorAll<HTMLElement>('[data-sky-float]')].map((el) => ({
    el,
    depth: Number(el.dataset['skyFloat']) || 1,
    // Measured by its parent, which the float never moves.
    anchor: el.parentElement ?? el,
  }));
  /** The elements a frame needs the place of, measured only when the layout changes. */
  const tracked = new Set<Element>([...path, ...floats.map((f) => f.anchor)]);

  let w = 0;
  let h = 0;
  let t = 0;
  /** The quiet sky, sorted by size. */
  let quiet: Star[] = [];
  const pointer = { x: -9999, y: -9999, nx: 0, ny: 0 };
  /** The section-local places of the tracked elements, from the last layout. */
  const rects = new Map<Element, Rect>();
  let layoutChanged = true;
  /** The section's top on the screen, read at the start of each frame. */
  let viewTop = 0;
  /** The band the canvas covers: its top in the section, its height and pixel ratio. */
  let bandTop = 0;
  let bandH = 0;
  let ratio = 1;
  let screenH = innerHeight;
  /** The canvas must be drawn again: the band moved or the layout changed. */
  let stale = true;

  const rectOf = (el: Element | null | undefined) => (el ? rects.get(el) : undefined) ?? NO_RECT;
  function measure(s: DOMRect) {
    layoutChanged = false;
    for (const el of tracked) {
      const r = el.getBoundingClientRect();
      rects.set(el, { x: r.left - s.left, y: r.top - s.top, w: r.width, h: r.height });
    }
  }
  const quietStar = (x: number, y: number): Star => {
    const depth = rnd(0.35, 1);
    const px = Math.max(2, Math.round(rnd(7, 12) * depth));
    return {
      x,
      y,
      hx: x,
      hy: y,
      ch: letter(),
      px,
      font: font({ weight: '400', family }, px),
      twinkle: rnd(0, 6.28),
      depth,
    };
  };

  /** Moves the canvas to the band and points its drawing at it. */
  function place() {
    canvas.style.translate = `0 ${String(bandTop)}px`;
    ctx?.setTransform(ratio, 0, 0, ratio, 0, -bandTop * ratio);
  }
  /** The band's top that keeps the screen, `screenTop` down the section, inside it. */
  const bandFor = (screenTop: number) =>
    Math.round(Math.max(0, Math.min(h - bandH, screenTop - (bandH - innerHeight) / 2)));

  /**
   * Sizes the canvas to the band. A section that grows or shrinks a little,
   * as a question of the FAQ opens, keeps its canvas: its wrapper clips what
   * reaches past the section.
   */
  function allocate() {
    if (!ctx) return;
    // A fifth more than a short section needs, so it can grow without a new canvas.
    const want = Math.max(1, Math.ceil(Math.min(h * 1.2, screenH * BAND)));
    const next = Math.min(
      devicePixelRatio || 1,
      1.5,
      Math.sqrt(MAX_PIXELS / Math.max(1, w * want)),
    );
    const need = Math.min(h, screenH * BAND);
    const keep = canvas.width === Math.round(w * ratio) && need <= bandH && want >= bandH * 0.7;
    if (!keep) {
      bandH = want;
      ratio = next;
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(bandH * ratio);
      canvas.style.height = `${String(bandH)}px`;
      Object.assign(ctx, { textAlign: 'center', textBaseline: 'middle' });
    }
    bandTop = bandH < h ? bandFor(-section.getBoundingClientRect().top) : 0;
    place();
    stale = true;
  }

  function fit() {
    const rect = section.getBoundingClientRect();
    // A section that only grew or shrank keeps its stars, so the sky never jumps.
    const keep = quiet.length > 0 && rect.width === w;
    if (!keep) screenH = innerHeight;
    const oldH = h;
    w = rect.width;
    h = rect.height;
    measure(rect);
    allocate();
    const count = Math.min(760, Math.round((w * h) / (w < 720 ? 3000 : 2500)));
    if (keep) {
      if (h === oldH) return;
      quiet = quiet.filter((s) => s.hy < h);
      for (let i = quiet.length; i < count; i++) quiet.push(quietStar(rnd(0, w), rnd(oldH, h)));
      quiet.sort(bySize);
      return;
    }
    quiet = Array.from({ length: count }, () => quietStar(rnd(0, w), rnd(0, h))).sort(bySize);
  }

  /** Seconds the quiet sky has waited since last drawn. */
  let wait = Infinity;
  let drawnTop = NaN;
  /** Seconds since the pointer last moved over the section. */
  let pointerQuiet = Infinity;

  /** The frame's one look at the page: where the section is, and the layout when it changed. */
  function read() {
    const s = section.getBoundingClientRect();
    viewTop = s.top;
    if (layoutChanged) measure(s);
  }

  function draw(frameDt: number) {
    if (!ctx || w === 0) return;
    const dt = still ? 0 : frameDt;
    t += dt;
    wait += dt;
    pointerQuiet += dt;
    // The band follows the screen down a section taller than it.
    if (bandH < h && (-viewTop < bandTop || innerHeight - viewTop > bandTop + bandH)) {
      const next = bandFor(-viewTop);
      if (next !== bandTop) {
        bandTop = next;
        place();
        stale = true;
      }
    }
    const lo = bandTop - 20;
    const hi = bandTop + bandH + 20;

    if (!still)
      for (const { el, depth, anchor } of floats) {
        const r = rectOf(anchor);
        const fromMiddle = (viewTop + r.y + r.h / 2 - innerHeight / 2) / innerHeight;
        const x = pointer.nx * 14 * depth;
        const y =
          -fromMiddle * 40 * depth + Math.sin(t * 0.7 + depth * 3) * 5 + pointer.ny * 10 * depth;
        el.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
      }

    // Every redraw costs the whole canvas, heavily so in a browser that draws
    // without the graphics card. The quiet sky drifts a pixel a second, so it is
    // drawn a couple of dozen times a second, and every frame only while the
    // pointer moves its stars or the path follows the scroll.
    const due = still
      ? stale
      : stale || wait >= TWINKLE || pointerQuiet < 0.6 || (path.length > 1 && viewTop !== drawnTop);
    stale = false;
    if (!due) return;
    const backDt = Math.min(0.1, wait);
    wait = 0;
    drawnTop = viewTop;
    ctx.clearRect(0, bandTop, w, bandH);
    if (path.length > 1) drawPath(viewTop);
    ctx.fillStyle = CREAM;
    let lastFont = '';
    const push = Math.min(3, backDt * 60);
    const k = pullOver(0.02, backDt);
    for (const s of quiet) {
      // A star far off the band waits where it is until the band comes to it.
      if (s.hy < lo - 30 || s.hy > hi + 30) continue;
      const tx = s.hx + Math.sin(t * 0.1 * s.depth + s.twinkle * 9) * 12;
      const ty = s.hy + Math.cos(t * 0.08 * s.depth + s.twinkle * 9) * 10;
      const dx = s.x - pointer.x;
      const dy = s.y - pointer.y;
      const dd = dx * dx + dy * dy;
      if (dd < PUSH_REACH) {
        const by = ((PUSH_REACH - dd) / PUSH_REACH) * 8 * push;
        s.x += (dx / Math.sqrt(dd + 1)) * by;
        s.y += (dy / Math.sqrt(dd + 1)) * by;
      }
      s.x += (tx - s.x) * k;
      s.y += (ty - s.y) * k;
      if (s.y < lo || s.y > hi) continue;
      const tw = 0.45 + 0.55 * Math.abs(Math.sin(t * 1.3 + s.twinkle));
      ctx.globalAlpha = (0.14 + 0.5 * tw) * s.depth;
      if (s.font !== lastFont) ctx.font = lastFont = s.font;
      ctx.fillText(s.ch, s.x, s.y);
    }
    ctx.globalAlpha = 1;
  }

  /** The line through the path's points, drawn as far as the reader has scrolled. */
  function drawPath(sectionTop: number) {
    if (!ctx) return;
    const points = path.map((el) => {
      const r = rectOf(el);
      return { x: r.x + r.w / 2, y: r.y + r.h * 0.55 };
    });
    const first = points[0];
    const lastPoint = points.at(-1);
    if (!first || !lastPoint) return;
    // The line reaches a point as it passes two thirds down the screen.
    const reach = still ? Infinity : innerHeight * 0.66 - sectionTop;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,59,47,0.55)';
    ctx.lineWidth = 1.5;
    ctx.shadowColor = 'rgba(255,59,47,0.9)';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(first.x, first.y);
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      if (!a || !b) continue;
      if (reach >= b.y) ctx.lineTo(b.x, b.y);
      else if (reach > a.y) {
        const k = (reach - a.y) / (b.y - a.y);
        ctx.lineTo(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k);
        break;
      } else break;
    }
    ctx.stroke();
    // Each point the line has reached flares as a star.
    for (const p of points) {
      if (reach < p.y) continue;
      const flare = still ? 1 : ease(clamp01((reach - p.y) / 120));
      const pulse = 0.75 + 0.25 * Math.sin(t * 2 + p.y);
      const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 46 * flare);
      glow.addColorStop(0, 'rgb(255,120,90)');
      glow.addColorStop(1, 'rgba(255,59,47,0)');
      ctx.globalAlpha = 0.55 * pulse * flare;
      ctx.fillStyle = glow;
      ctx.fillRect(p.x - 50, p.y - 50, 100, 100);
    }
    ctx.restore();
  }

  // A reader who asks for less motion still gets a frame when the band or the layout moves.
  const { run, signal } = whileSeen(section, draw, false, read);
  section.addEventListener(
    'pointermove',
    (event) => {
      if (still) return;
      const r = section.getBoundingClientRect();
      pointerQuiet = 0;
      pointer.x = event.clientX - r.left;
      pointer.y = event.clientY - r.top;
      pointer.nx = (event.clientX / innerWidth) * 2 - 1;
      pointer.ny = (event.clientY / innerHeight) * 2 - 1;
    },
    { signal },
  );
  section.addEventListener('pointerleave', () => Object.assign(pointer, { x: -9999, y: -9999 }), {
    signal,
  });
  let ready = false;
  // The section or a tracked part changing size moves the sky: the section's
  // own size refits it (its canvas stays unless far off), a part's is measured
  // at the next frame.
  const resized = new ResizeObserver(() => {
    if (!ready) return;
    const r = section.getBoundingClientRect();
    if (r.width !== w || r.height !== h) fit();
    else layoutChanged = true;
  });
  // A taller window than the band was made for: a phone's toolbar fits in the band's room.
  addEventListener(
    'resize',
    () => {
      if (!ready || innerHeight <= screenH) return;
      screenH = innerHeight;
      allocate();
    },
    { signal },
  );
  document.addEventListener(
    'astro:before-swap',
    () => {
      resized.disconnect();
    },
    { once: true },
  );

  void document.fonts.load(`900 40px ${family}`).then(() => {
    if (signal.aborted) return;
    ready = true;
    fit();
    resized.observe(section);
    for (const el of tracked) resized.observe(el);
    run();
  });
}

/** Starts the sky of every `canvas[data-sky]` each time a page shows. */
export function startSkies() {
  document.addEventListener('astro:page-load', () => {
    for (const canvas of document.querySelectorAll<HTMLCanvasElement>('canvas[data-sky]')) {
      // The canvas sits in its clipping layer, put first in the section.
      const section = canvas.parentElement?.parentElement;
      if (section) sky(section, canvas);
    }
  });
}
