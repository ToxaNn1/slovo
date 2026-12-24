import {
  ENTRY_KINDS,
  renderStress,
  type CollectionLink,
  type ColorTokens,
  type Entry,
  type EntryKind,
} from '@slovo/contracts';
import type { Edition } from '@slovo/server-core';
import { html, raw } from 'hono/html';
import type { HtmlEscapedString } from 'hono/utils/html';

/** The order the page lists the kinds of Entries in, the Feed's (CONTEXT.md). */
const KINDS: readonly EntryKind[] = ENTRY_KINDS;

/** What the page shows of an Entry: its text (a Word's Lemma), with Stress where it has one, and one line under it. */
function shownOf(entry: Entry): { readonly title: string; readonly line: string } {
  switch (entry.kind) {
    case 'word':
      return { title: renderStress(entry), line: entry.primaryDefinition };
    case 'correction':
      return { title: entry.standardEquivalents.join(', '), line: entry.explanation };
    case 'idiom':
      return { title: entry.expression, line: entry.primaryDefinition };
    case 'synonymRow': {
      const { text, stress } = entry.dominant;
      return { title: renderStress({ lemma: text, stress }), line: entry.meaning };
    }
    case 'tip':
      return { title: entry.title, line: entry.explanation };
  }
}

/** The weights a font file of the Edition may hold, by the end of its name (`Onest-SemiBold.ttf`). */
const FONT_WEIGHTS: readonly (readonly [string, number])[] = [
  ['Regular', 400],
  ['Medium', 500],
  ['SemiBold', 600],
  ['Bold', 700],
  ['ExtraBold', 800],
  ['Black', 900],
];

/** A font family name as CSS may quote it: letters, digits, spaces and dashes only. */
const familyName = (family: string) => family.replace(/[^\p{L}\p{N} -]/gu, '');

/** The custom properties of one colour scheme, the Edition's colours the page wears. */
function colorProperties(colors: ColorTokens): string {
  const { background, surface, ink, muted, accent, accentText, onAccent, tileEdge, line } = colors;
  return Object.entries({
    background,
    surface,
    ink,
    muted,
    accent,
    accentText,
    onAccent,
    tileEdge,
    line,
  })
    .map(([name, value]) => `--${name}: ${value};`)
    .join(' ');
}

/**
 * The page's style, in the Edition's look: its colours, light and dark by
 * the reader's system, and its two font families from the Edition's font
 * files, served at `fonts/<file>` next to the page. Without tokens the page
 * keeps the browser's colours and fonts.
 */
function styleOf(edition: Edition): string {
  const { colors, fontFamilies } = edition.tokens;
  const families = fontFamilies === undefined ? [] : [fontFamilies.word, fontFamilies.ui];
  const faces = families
    .map(familyName)
    .flatMap((family) =>
      FONT_WEIGHTS.filter(([suffix]) => edition.fonts.has(`${family}-${suffix}.ttf`)).map(
        ([suffix, weight]) =>
          `@font-face { font-family: '${family}'; font-weight: ${String(weight)}; font-display: swap; src: url("fonts/${family}-${suffix}.ttf") format("truetype"); }`,
      ),
    );
  const word =
    fontFamilies === undefined ? 'serif' : `'${familyName(fontFamilies.word)}', sans-serif`;
  const ui =
    fontFamilies === undefined
      ? 'system-ui, sans-serif'
      : `'${familyName(fontFamilies.ui)}', system-ui, sans-serif`;
  const schemes =
    colors === undefined
      ? ''
      : `:root { color-scheme: light dark; ${colorProperties(colors.light)} }
        @media (prefers-color-scheme: dark) { :root { ${colorProperties(colors.dark)} } }`;
  return `${faces.join('\n')}
    ${schemes}
    * { box-sizing: border-box; }
    body { margin: 0; background: var(--background, Canvas); color: var(--ink, CanvasText); font-family: ${ui}; font-size: 17px; line-height: 1.5; -webkit-text-size-adjust: 100%; }
    main { max-width: 40rem; margin: 0 auto; padding: 40px 16px 56px; }
    h1 { font-family: ${word}; font-weight: 900; font-size: clamp(30px, 8vw, 44px); line-height: 1.1; margin: 0 0 12px; overflow-wrap: anywhere; }
    h2 { font-weight: 600; font-size: 13px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--accentText, inherit); margin: 32px 0 12px; }
    .note { color: var(--muted, inherit); font-size: 15px; margin: 0; }
    dl { margin: 0; display: grid; gap: 10px; }
    .entry { background: var(--surface, transparent); border: 1px solid var(--line, currentColor); border-radius: 18px; padding: 16px 18px; }
    dt { font-family: ${word}; font-weight: 800; font-size: 20px; line-height: 1.25; overflow-wrap: anywhere; }
    dd { margin: 6px 0 0; color: var(--muted, inherit); }
    .open { display: inline-block; margin-top: 36px; padding: 16px 28px; border-radius: 16px; background: var(--accent, LinkText); color: var(--onAccent, Canvas); font-weight: 700; text-decoration: none; }
    .open + .note { margin-top: 16px; }`;
}

/** A page of the Edition, in its language and its look: HTML and CSS, no script. */
function page(
  edition: Edition,
  title: string,
  body: HtmlEscapedString | Promise<HtmlEscapedString>,
) {
  return html`<!doctype html>
    <html lang="${edition.config.locale}">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>${title}</title>
        <style>
          ${raw(styleOf(edition))}
        </style>
      </head>
      <body>
        <main>${body}</main>
      </body>
    </html>`;
}

/**
 * The web page of a Collection Link: the Collection's name, the
 * Entries of the link the Edition's tables have, by kind in the link's order,
 * the line that it is a snapshot, the link that opens it in the app and the
 * TestFlight line, or the link to the app's Google Play page when the
 * visitor is given one. It shows what the link stores and nothing more.
 */
export function collectionPage(
  edition: Edition,
  scheme: string,
  id: string,
  link: CollectionLink,
  entries: readonly Entry[],
  googlePlay?: string,
) {
  const strings = edition.strings.collections.link;
  const inLinkOrder = [...entries].sort(
    (a, b) => link.entryIds.indexOf(a.id) - link.entryIds.indexOf(b.id),
  );
  const sections = KINDS.map((kind) => {
    const ofKind = inLinkOrder.filter((entry) => entry.kind === kind).map(shownOf);
    if (ofKind.length === 0) return '';
    return html`<h2>${strings.page.kinds[kind]}</h2>
      <dl>
        ${ofKind.map(
          ({ title, line }) =>
            html`<div class="entry">
              <dt>${title}</dt>
              <dd>${line}</dd>
            </div> `,
        )}
      </dl> `;
  });
  // The app's link, `<scheme>://c/<id>?edition=<id>`, which opens in the Edition it names (ADR 0065).
  const appLink = `${scheme}://c/${id}?edition=${edition.config.id}`;
  return page(
    edition,
    strings.page.title.replace('{name}', () => link.name),
    html`<h1>${link.name}</h1>
      <p class="note">${strings.page.snapshot}</p>
      ${sections}
      <a class="open" href="${appLink}">${strings.page.open}</a>
      ${
        googlePlay === undefined
          ? html`<p class="note">${strings.page.testFlight}</p>`
          : html`<p class="note"><a href="${googlePlay}">${strings.page.googlePlay}</a></p>`
      }`,
  );
}

/** The page of a link that isn't available: unknown, malformed, or of an Edition that doesn't serve it. */
export function unavailablePage(edition: Edition) {
  const { notFound } = edition.strings.collections.link;
  return page(edition, notFound, html`<h1>${notFound}</h1>`);
}
