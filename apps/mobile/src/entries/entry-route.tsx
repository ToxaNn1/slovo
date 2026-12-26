import { linkPlays, linkShares, linkSourceOf, type EntryLinkSource } from '@slovo/core';
import type { ReactElement } from 'react';

import { editionStrings } from '../edition/edition';
import { useQueryParam, useSegmentParam } from '../route-params';
import { useCollectionList } from '../saved/collections';
import { EntryScreen } from './entry-screen';

/** What an Entry route reads from its URL: the Entry, the name of its link back and the stack's own params. */
interface EntryRouteParams {
  readonly entryId: string;
  readonly back: string | undefined;
  readonly from: string | undefined;
  readonly play: string | undefined;
  readonly share: string | undefined;
  readonly collectionId: string | undefined;
}

/** How one stack opens its Entry screen: the link back without a `back` param, and what opened the Entry. */
interface EntryStack {
  /** The name of the link back when the URL names none; a hook, as a Collection reads its name. */
  useDefaultBack: (params: EntryRouteParams) => string;
  openedFrom: (params: EntryRouteParams) => EntryLinkSource | 'search' | undefined;
  /** Whether the card reads its Word once as it shows: only a link's, from the widget. */
  playsOnOpen: (params: EntryRouteParams) => boolean;
  /** Whether the card opens its share sheet as it shows: only a link's, from the widget's share button; none says no. */
  sharesOnOpen?: (params: EntryRouteParams) => boolean;
  /** Whether the stack is a tab of Saved, where an Entry takes no side swipes. */
  inSaved: boolean;
  /** The stack's Entry route, such as `/saved/favorites`: the path of its Entries without the id. */
  routeOf: (params: EntryRouteParams) => string;
}

/** Opened from a list, which makes nothing Seen by its opening. */
const fromList = (): undefined => undefined;

/** Opened from inside the app, which plays nothing by its opening. */
const playsNothing = (): boolean => false;

/** The Collection's name, or the Collections title for a Collection that is gone. */
function useCollectionBack({ collectionId }: EntryRouteParams): string {
  const collection = useCollectionList().find(({ id }) => id === collectionId);
  return collection?.name ?? editionStrings.collections.title;
}

const stacks = {
  /** A link, `slovo-<edition id>://entry/<id>`, or the Feed: a notification or the widget opens it as Seen. */
  link: {
    useDefaultBack: () => editionStrings.tabs.home,
    openedFrom: linkSourceOf,
    playsOnOpen: linkPlays,
    sharesOnOpen: linkShares,
    inSaved: false,
    routeOf: () => '/entry',
  },
  /** A Search result, which makes nothing Seen. */
  search: {
    useDefaultBack: () => editionStrings.search.title,
    openedFrom: () => 'search',
    playsOnOpen: playsNothing,
    inSaved: false,
    routeOf: () => '/search',
  },
  /** A Word of «Попередні слова», on the Dashboard's stack, which makes nothing Seen. */
  dashboard: {
    useDefaultBack: () => editionStrings.dashboard.previousWords.title,
    openedFrom: () => 'search',
    playsOnOpen: playsNothing,
    inSaved: false,
    routeOf: () => '/word',
  },
  history: {
    useDefaultBack: () => editionStrings.history.title,
    openedFrom: fromList,
    playsOnOpen: playsNothing,
    inSaved: true,
    routeOf: () => '/saved/history',
  },
  favorites: {
    useDefaultBack: () => editionStrings.favorites.title,
    openedFrom: fromList,
    playsOnOpen: playsNothing,
    inSaved: true,
    routeOf: () => '/saved/favorites',
  },
  learning: {
    useDefaultBack: () => editionStrings.learning.title,
    openedFrom: fromList,
    playsOnOpen: playsNothing,
    inSaved: true,
    routeOf: () => '/saved/learning',
  },
  wordsOfTheDay: {
    useDefaultBack: () => editionStrings.wordOfTheDayArchive.title,
    openedFrom: fromList,
    playsOnOpen: playsNothing,
    inSaved: true,
    routeOf: () => '/saved/words-of-the-day',
  },
  collection: {
    useDefaultBack: useCollectionBack,
    openedFrom: fromList,
    playsOnOpen: playsNothing,
    inSaved: true,
    routeOf: ({ collectionId }) => `/saved/collections/${collectionId ?? ''}`,
  },
} satisfies Record<string, EntryStack>;

/**
 * The Entry route of one stack, for its `[entryId].tsx` file: the Entry screen
 * of the Entry in the URL, its link back named by the `back` param or the
 * stack's default. The Entries it links open on the same stack.
 */
export function entryRoute(stack: keyof typeof stacks): () => ReactElement {
  const {
    useDefaultBack,
    openedFrom,
    playsOnOpen,
    sharesOnOpen = playsNothing,
    inSaved,
    routeOf,
  }: EntryStack = stacks[stack];
  return function EntryRoute() {
    const params: EntryRouteParams = {
      entryId: useSegmentParam('entryId'),
      back: useQueryParam('back'),
      from: useQueryParam('from'),
      play: useQueryParam('play'),
      share: useQueryParam('share'),
      collectionId: useQueryParam('collectionId'),
    };
    const defaultBack = useDefaultBack(params);
    return (
      // A stack back from hiding fills its one screen with the next link's Entry
      // (`useReplaceOpenEntry`), which must take that link's asks as a new screen does.
      <EntryScreen
        key={[params.entryId, params.from, params.play, params.share].join(' ')}
        entryId={params.entryId}
        back={params.back ?? defaultBack}
        openedFrom={openedFrom(params)}
        playOnOpen={playsOnOpen(params)}
        shareOnOpen={sharesOnOpen(params)}
        inSaved={inSaved}
        route={routeOf(params)}
      />
    );
  };
}
