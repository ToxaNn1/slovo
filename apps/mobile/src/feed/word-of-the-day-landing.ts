import { readerPlace } from './reader-place';

export type { FeedOpener, LandingAsked, WordOfTheDayLanding } from '@slovo/core';

/** The app's one landing, the Reader's Place's own, which the outside links ask for. */
export const wordOfTheDayLanding = readerPlace.landing;
