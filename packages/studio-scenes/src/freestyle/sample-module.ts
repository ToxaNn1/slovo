/**
 * A free-style module as the model writes one (#2256): someone walks along
 * a street, takes out a phone, and SLOVO is on its screen. The page's fake
 * API and the smoke render draw it; it is a string, run in a browser only.
 */
export const SAMPLE_FREESTYLE_MODULE = String.raw`function Video({ frame, fps, durationInFrames, width, height, h, interpolate, Easing, random, colors, Screenshot, screenshots, Sound }) {
  const t = frame / fps;
  const unit = Math.min(width, height) / 100;
  const ground = height * 0.78;
  const ease = { easing: Easing.inOut(Easing.cubic), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' };
  const walkEnd = durationInFrames * 0.45;
  const x = interpolate(frame, [0, walkEnd], [-12 * unit, width * 0.42], ease);
  const step = Math.sin(t * 7) * (frame < walkEnd ? 1 : 0);
  const lift = interpolate(frame, [walkEnd, walkEnd + fps], [0, 1], ease);
  const zoom = interpolate(frame, [walkEnd + fps, walkEnd + 2.2 * fps], [0, 1], ease);

  const houses = [];
  for (let i = 0; i < 7; i += 1) {
    const w = (14 + random('w' + i) * 12) * unit;
    const hgt = (22 + random('h' + i) * 30) * unit;
    const left = i * width / 6 - (t * 6 * unit) % (width / 6);
    houses.push(h('rect', { key: 'h' + i, x: left, y: ground - hgt, width: w, height: hgt, rx: unit, fill: i % 2 ? colors.soft : colors.sky, opacity: 0.85 }));
  }

  const legA = 12 * step;
  const person = h('g', { transform: 'translate(' + x + ' ' + (ground - 34 * unit) + ')' },
    h('circle', { cx: 0, cy: 0, r: 4.5 * unit, fill: colors.ink }),
    h('line', { x1: 0, y1: 5 * unit, x2: 0, y2: 20 * unit, stroke: colors.ink, strokeWidth: 2.4 * unit, strokeLinecap: 'round' }),
    h('line', { x1: 0, y1: 20 * unit, x2: legA * 0.5 * unit, y2: 34 * unit, stroke: colors.ink, strokeWidth: 2.4 * unit, strokeLinecap: 'round' }),
    h('line', { x1: 0, y1: 20 * unit, x2: -legA * 0.5 * unit, y2: 34 * unit, stroke: colors.ink, strokeWidth: 2.4 * unit, strokeLinecap: 'round' }),
    h('line', { x1: 0, y1: 9 * unit, x2: (4 + 5 * lift) * unit, y2: (16 - 9 * lift) * unit, stroke: colors.ink, strokeWidth: 2.2 * unit, strokeLinecap: 'round' }),
    h('rect', { x: (7 + 5 * lift) * unit, y: (11 - 9 * lift) * unit, width: 4 * unit, height: 7 * unit, rx: 0.8 * unit, fill: colors.accent, opacity: lift }));

  const phoneW = interpolate(zoom, [0, 1], [4 * unit, width * 0.56]);
  const phoneH = phoneW * 2;
  const phoneX = interpolate(zoom, [0, 1], [x + 9 * unit, (width - phoneW) / 2]);
  const phoneY = interpolate(zoom, [0, 1], [ground - 30 * unit, (height - phoneH) / 2]);
  const pad = phoneW * 0.06;
  const screen = screenshots.length > 0
    ? h(Screenshot, { id: screenshots[0], x: phoneX + pad, y: phoneY + pad * 2, width: phoneW - pad * 2, height: phoneH - pad * 4, radius: pad })
    : h('g', null,
        h('rect', { x: phoneX + pad, y: phoneY + pad * 2, width: phoneW - pad * 2, height: phoneH - pad * 4, rx: pad, fill: colors.paper }),
        h('text', { x: phoneX + phoneW / 2, y: phoneY + phoneH / 2, textAnchor: 'middle', fontSize: phoneW * 0.17, fontWeight: 900, fill: colors.accent }, 'SLOVO'));
  const phone = h('g', { opacity: zoom > 0 ? 1 : 0 },
    h('rect', { x: phoneX, y: phoneY, width: phoneW, height: phoneH, rx: pad * 2, fill: colors.ink }),
    screen);

  return h('svg', { width, height, viewBox: '0 0 ' + width + ' ' + height },
    h('rect', { width, height, fill: colors.paper }),
    h(Sound, { id: 'pluck', at: Math.round(walkEnd), volume: 0.6 }),
    h(Sound, { id: 'whoosh', at: Math.round(walkEnd + fps), volume: 0.8 }),
    h('g', { opacity: 1 - zoom * 0.7 }, houses,
      h('rect', { x: 0, y: ground, width, height: height - ground, fill: colors.leaf, opacity: 0.5 }),
      person),
    phone);
}`;
