import { CollectionLinkIdSchema } from '@slovo/contracts';
import { isOwnWordId, linkFromOutside, linkTo, parseLink, type FeedOpener } from '@slovo/core';

import { EDITION_PARAM } from '../edition/edition-link';
import { APP_INTENT_PARAM, APP_INTENT_ROUTES, APP_INTENTS, type AppIntent } from './app-intents';

/**
 * The path of an Entry on any of its routes: from a link, the Game, Search,
 * the Dashboard, Favorites, History, Learning, the Word of the Day archive or
 * a Collection.
 */
const entryPath =
  /^\/(?:entry|game|search|word|saved\/(?:favorites|history|learning|words-of-the-day)|saved\/collections\/[^/]+)\/[^/]+$/;

/** A path under `/c`, where a Collection Link opens as `/c/<id>`. */
const collectionLinksPath = /^\/c(?:\/|$)/;

/** A link's scheme, such as `slovo://`, after which its host is the first part of the path. */
const schemePrefix = /^[a-z][a-z0-9+.-]*:\/\//i;

/**
 * Expo Go's link, `exp://<host>:<port>/--/<path>` (or `exps://`), up to its
 * `/--`, after which comes the route; with no `/--`, the whole link names the
 * app's start.
 */
const expoGoPrefix = /^exps?:\/\/(?:[^/]*\/--(?=\/|$)|[^/]*\/?$)/i;

/** The origin of a web address, with its host, which Expo Router leaves out of the path it opens. */
const webOrigin = /^https?:\/\/([^/?#]*)/i;

/** The path and search of the route a link opens, and the Edition it names, if any. */
interface Route {
  readonly path: string;
  readonly search: string;
  /** The Edition the link names (ADR 0065): a web address by its first path part, any other by `edition=<id>`. */
  readonly edition: string | null;
}

/**
 * The route a link opens, as Expo Router reads it: after the scheme, or after
 * the origin `https://<domain>/<edition>` of the app's one domain, in any
 * letter case, or after Expo Go's `exp://<host>:<port>/--`, or, for the dev client's link
 * (`<scheme>://expo-development-client/?url=<link>`), that of the link in its
 * `url`. Nothing for a web address of any other host, which the app never
 * opens (ADR 0065).
 */
function routeOf(link: string, domain: string): Route | undefined {
  const host = webOrigin.exec(link)?.[1];
  if (host !== undefined && host.toLowerCase() !== domain.toLowerCase()) return undefined;
  const [location = '', search = ''] = link.replace(webOrigin, '').replace(/#.*$/, '').split('?');
  const rest = location.replace(expoGoPrefix, '').replace(schemePrefix, '');
  if (schemePrefix.test(location) && /^expo-development-client\/?$/.test(rest)) {
    const inner = new URLSearchParams(search).get('url') ?? '';
    return routeOf(inner, domain);
  }
  const path = `/${rest.replace(/^\/+/, '')}`;
  if (host === undefined) {
    return { path, search, edition: new URLSearchParams(search).get(EDITION_PARAM) };
  }
  const [, edition = '', ...under] = path.split('/');
  return { path: `/${under.join('/')}`, search, edition };
}

/** A path with each run of `/` made one and no `/` at its end, as Expo Router matches it. */
function normalPath(path: string): string {
  return path.replace(/\/{2,}/g, '/').replace(/(.)\/$/, '$1');
}

/**
 * The path a link from outside the app opens, such as a link another app or
 * a web page opens with the app's scheme, or nothing for a link the app
 * ignores. A Collection Link, `https://<domain>/<edition>/c/<id>` (the only web
 * address iOS hands the app; one of any other host opens nothing) or the
 * scheme + `c/<id>?edition=<edition>`, opens `/c/<id>` with
 * none of its search params; any other link under `c/`, with an id the
 * backend never makes, opens nothing. A link to an Entry, on any of
 * its routes and whatever its slashes, opens with its path and none of its
 * search params, so it can't name the label of «Назад» or pass for a
 * notification's link, which never comes from outside (`NotificationTaps`
 * opens it inside the app). Only the widget's link keeps its mark, and its
 * marks to play the Entry's pronunciation and to open its share sheet, only to
 * `/entry/<id>` and only with the key of the Widget Snapshot the widget reads
 * now, which an app or a web page can't read; any other is a plain link, so
 * its Entry is not Seen and goes into no History. Every other link, the dev
 * client's among them, goes on to Expo Router with its path and search.
 */
function outsidePath(route: Route, widgetLinkKey: string | undefined): string | null {
  const path = normalPath(route.path);
  if (collectionLinksPath.test(path)) {
    const id = path.slice('/c/'.length);
    return CollectionLinkIdSchema.safeParse(id).success ? `/c/${id}` : null;
  }
  if (!entryPath.test(path))
    return route.search === '' ? route.path : `${route.path}?${route.search}`;
  const link = parseLink(`${path}?${route.search}`);
  const opened = link === undefined ? undefined : linkFromOutside(link, widgetLinkKey);
  return opened?.source !== 'widget'
    ? path
    : linkTo(opened.entryId, 'widget', { play: opened.play, share: opened.share });
}

/**
 * The screen of the Own Word a link names, or nothing for a link to an Entry.
 * The widget's Swift links to all it shows as `/entry/<id>`, and an Own Word is
 * no Entry. The screen marks nothing, so it opens whatever the link's source.
 */
function ownWordPath(route: Route): string | undefined {
  const id = parseLink(normalPath(route.path))?.entryId;
  return id !== undefined && isOwnWordId(id)
    ? `/saved/own-words/${encodeURIComponent(id)}`
    : undefined;
}

/** The App Intent a link's route is, by its path and mark (`APP_INTENT_ROUTES`), or none. */
function appIntentOf(route: Route, domain: string): AppIntent | undefined {
  const path = normalPath(route.path);
  const named = new URLSearchParams(route.search).get(APP_INTENT_PARAM);
  return APP_INTENTS.find(
    (intent) => intent === named && routeOf(APP_INTENT_ROUTES[intent], domain)?.path === path,
  );
}

/** What the outside links read and ask of the app for the App Intents. */
export interface AppIntentLandings {
  /** Whether the Feature Switch `appIntents` is on in effect. */
  on(): Promise<boolean>;
  /**
   * Asks the Feed to land on today's Word of the Day card, opened by the
   * Dashboard or by the link itself (`FeedOpener`).
   */
  landOnWordOfTheDay(feedOpener: FeedOpener): void;
}

/** What the outside links read and ask of the app for a widget link that opens while it runs. */
export interface WidgetEntries {
  /** Whether the Feature Switch `replaceOpenEntry` is on in effect. */
  replaceOpenEntry(): Promise<boolean>;
  /** Opens the widget's Entry in place of the open Entry, or an Own Word's screen (`NotificationTaps`). */
  open: (path: string) => void;
}

/**
 * Expo Router's `redirectSystemPath` (`app/+native-intent.tsx`), which sees
 * every link from outside the app and none from inside it, over the key of
 * the Widget Snapshot the widget reads now, or none without one. The widget's
 * link to an Entry that comes while the app runs, with `replaceOpenEntry` on
 * in effect, goes to `widgetEntries` in place of Expo Router, which would push
 * its Entry over the open one; the link that launches the app opens as it
 * came, over a stack that holds nothing yet. A link to an Own Word opens its
 * screen, over Saved while the app runs. An App
 * Intent's link opens its route without its mark: «Слово дня» the Feed,
 * landing on today's Word of the Day card, and «Відкрити гру» the Game; with
 * `appIntents` off in effect, or unknown, both open the app's start, the Feed
 * as it was. A link that names another Edition than the
 * active one (`edition=<id>`, or the web address's `/<edition>/` path, ADR
 * 0065), left from before a switch or shared from another Edition, opens the
 * app's start, the active Edition's Feed.
 */
export function createOutsideLinks({
  domain,
  editionId,
  widgetLinkKey,
  appIntents,
  widgetEntries,
}: {
  /** The app's one domain (AppConfig), the one host whose web addresses the app opens. */
  domain: string;
  /** The active Edition's id. */
  editionId: string;
  widgetLinkKey: () => Promise<string | undefined>;
  appIntents: AppIntentLandings;
  widgetEntries: WidgetEntries;
}): (link: { path: string; initial: boolean }) => Promise<string | null> {
  return async ({ path, initial }) => {
    const route = routeOf(path, domain);
    if (route === undefined) return null;
    if (route.edition !== null && route.edition !== editionId) return '/';
    const ownWord = ownWordPath(route);
    if (ownWord !== undefined) {
      if (initial) return ownWord;
      widgetEntries.open(ownWord);
      return null;
    }
    const intent = appIntentOf(route, domain);
    if (intent === undefined) {
      const opened = outsidePath(route, await widgetLinkKey());
      const fromWidget = opened !== null && parseLink(opened)?.source === 'widget';
      if (initial || !fromWidget) return opened;
      if (!(await widgetEntries.replaceOpenEntry().catch(() => false))) return opened;
      widgetEntries.open(opened);
      return null;
    }
    if (!(await appIntents.on().catch(() => false))) return '/';
    if (intent === 'wordOfTheDay') {
      // At launch the app's start opens, and its Dashboard opens the Feed. While
      // the app runs the link opens the Feed itself: a Feed in sight lands the
      // ask at once, so a way through the Dashboard would leave the reader there.
      appIntents.landOnWordOfTheDay(initial ? 'dashboard' : 'link');
      return initial ? '/' : '/feed';
    }
    return routeOf(APP_INTENT_ROUTES[intent], domain)?.path ?? '/';
  };
}
