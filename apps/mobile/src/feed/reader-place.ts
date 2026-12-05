import { createReaderPlace } from '@slovo/core';

import { keep } from '../keep';

/** The app's one Reader's Place, which the Feed's screen tells and moves its pager by. */
export const readerPlace = createReaderPlace({ kept: keep });
