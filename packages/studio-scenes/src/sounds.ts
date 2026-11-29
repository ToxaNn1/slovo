// oxlint-disable-next-line typescript/triple-slash-reference -- carries the asset module types to the packages that import the composition
/// <reference path="./assets.d.ts" />
import type { SoundId } from './timeline';

import beat from './assets/sounds/beat.wav';
import chime from './assets/sounds/chime.wav';
import crack from './assets/sounds/crack.wav';
import horn from './assets/sounds/horn.wav';
import knock1 from './assets/sounds/knock-1.wav';
import knock2 from './assets/sounds/knock-2.wav';
import knock3 from './assets/sounds/knock-3.wav';
import miss from './assets/sounds/miss.wav';
import pad from './assets/sounds/pad.wav';
import pluck from './assets/sounds/pluck.wav';
import pop from './assets/sounds/pop.wav';
import stamp from './assets/sounds/stamp.wav';
import swish from './assets/sounds/swish.wav';
import whoosh from './assets/sounds/whoosh.wav';

/** Our sounds by id, copied from apps/video/sounds (synthesised there, SOUNDS.md). */
export const SOUNDS: Readonly<Record<SoundId, string>> = {
  beat,
  chime,
  crack,
  horn,
  'knock-1': knock1,
  'knock-2': knock2,
  'knock-3': knock3,
  miss,
  pad,
  pluck,
  pop,
  stamp,
  swish,
  whoosh,
};
