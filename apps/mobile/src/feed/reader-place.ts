import { createReaderPlace } from '@slovo/core';

import { keep } from '../keep';

export type { ReaderPlace } from '@slovo/core';

/** The app's one Reader's Place, which the Feed's screen tells and moves its pager by. */
export const readerPlace = createReaderPlace({ kept: keep });
