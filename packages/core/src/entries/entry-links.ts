/**
 * The links to an Entry: the one format of the link a notification and the
 * home-screen widget open (`/entry/<id>?from=<source>`), and what each source
 * marks. A notification's or the widget's link opens its Entry as Seen and
 * puts it in History (`Composition.openedFromNotification`, `Widget.opened`);
 * a plain link marks nothing. The widget's Swift writes the same link with
 * the app's scheme, its key and the Edition. Only the widget's link may
 * also play its Entry's pronunciation as it opens (`play=1`): the large
 * widget's, and the medium widget's ▶ — or open its share sheet
 * (`share=1`), the widget's share button.
 */

/** Where outside the app an Entry link opened from: a notification or the home-screen widget. */
export type EntryLinkSource = 'notification' | 'widget';

const SOURCES: readonly EntryLinkSource[] = ['notification', 'widget'];

/** An Entry link: the Entry it opens and where it opened from, or nothing for a plain link. */
export interface EntryLink {
  readonly entryId: string;
  readonly source: EntryLinkSource | undefined;
  /** Whether it plays its Entry's pronunciation as it opens: only the widget's link may. */
  readonly play: boolean;
  /** Whether it opens its Entry's share sheet as it opens: only the widget's link may. */
  readonly share: boolean;
}

/** What the widget's link may also ask as its Entry opens: to play its pronunciation or to share it. */
export interface WidgetLinkMark {
  readonly play?: boolean;
  readonly share?: boolean;
}

/** An Entry link as it came, with the key of the Widget Snapshot the widget's link carries. */
export interface ParsedEntryLink extends EntryLink {
  readonly key: string | undefined;
}

/** The path of an Entry's link, `/entry/<id>`. */
const entryPath = /^\/entry\/([^/]+)$/;

/** The link to an Entry, opened as from `source`; the widget's may also play its pronunciation or share it. */
export function linkTo(
  entryId: string,
  ...[source, mark]: ['notification'] | ['widget', WidgetLinkMark?]
): string {
  const play = mark?.play === true ? '&play=1' : '';
  const share = mark?.share === true ? '&share=1' : '';
  return `/entry/${encodeURIComponent(entryId)}?from=${source}${play}${share}`;
}

/** Whether the search params of an Entry link say it plays its pronunciation as it opens. */
export function linkPlays({
  from,
  play,
}: {
  readonly from?: string | undefined;
  readonly play?: string | undefined;
}): boolean {
  return linkSourceOf({ from }) === 'widget' && play === '1';
}

/** Whether the search params of an Entry link say it opens its share sheet as it opens. */
export function linkShares({
  from,
  share,
}: {
  readonly from?: string | undefined;
  readonly share?: string | undefined;
}): boolean {
  return linkSourceOf({ from }) === 'widget' && share === '1';
}

/** Where the search params of an Entry link say it opened from, or nothing for a link from inside the app. */
export function linkSourceOf({
  from,
}: {
  readonly from?: string | undefined;
}): EntryLinkSource | undefined {
  return SOURCES.find((source) => source === from);
}

/** The Entry link of a path and search, or nothing for a path other than `/entry/<id>`. */
export function parseLink(link: string): ParsedEntryLink | undefined {
  const [beforeFragment = ''] = link.split('#');
  const [path = '', search = ''] = beforeFragment.split('?');
  const encoded = entryPath.exec(path)?.[1];
  if (encoded === undefined) return undefined;
  let entryId: string;
  try {
    entryId = decodeURIComponent(encoded);
  } catch {
    return undefined;
  }
  const from = searchParam(search, 'from');
  return {
    entryId,
    source: linkSourceOf({ from }),
    key: searchParam(search, 'key'),
    play: linkPlays({ from, play: searchParam(search, 'play') }),
    share: linkShares({ from, share: searchParam(search, 'share') }),
  };
}

/** The first value of a search param, decoded as a web address decodes it, or nothing without one. */
function searchParam(search: string, name: string): string | undefined {
  for (const pair of search.split('&')) {
    const [key = '', ...value] = pair.split('=');
    if (key !== name) continue;
    const raw = value.join('=').replace(/\+/g, ' ');
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return undefined;
}

/**
 * An Entry link that came from outside the app, as the app opens it. Only
 * the widget's link keeps its source, and only with the key of the Widget
 * Snapshot the widget reads now, which an app or a web page can't read; any
 * other is a plain link, so its Entry is not Seen and goes into no History. A
 * notification's link never comes from outside: the app opens it inside.
 * The marks to play and to share go with the widget's source.
 */
export function linkFromOutside(
  link: ParsedEntryLink,
  widgetLinkKey: string | undefined,
): EntryLink {
  const fromWidget =
    link.source === 'widget' && widgetLinkKey !== undefined && link.key === widgetLinkKey;
  return fromWidget
    ? { entryId: link.entryId, source: 'widget', play: link.play, share: link.share }
    : { entryId: link.entryId, source: undefined, play: false, share: false };
}
