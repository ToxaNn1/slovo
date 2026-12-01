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

import applause from './assets/sounds/applause.mp3';
import bell from './assets/sounds/bell.mp3';
import birds from './assets/sounds/birds.mp3';
import bubbles from './assets/sounds/bubbles.mp3';
import car from './assets/sounds/car.mp3';
import cat from './assets/sounds/cat.mp3';
import cheer from './assets/sounds/cheer.mp3';
import clock from './assets/sounds/clock.mp3';
import cloth from './assets/sounds/cloth.mp3';
import cow from './assets/sounds/cow.mp3';
import creak from './assets/sounds/creak.mp3';
import crow from './assets/sounds/crow.mp3';
import crowd from './assets/sounds/crowd.mp3';
import dog from './assets/sounds/dog.mp3';
import door from './assets/sounds/door.mp3';
import doorKnock from './assets/sounds/door-knock.mp3';
import drip from './assets/sounds/drip.mp3';
import duck from './assets/sounds/duck.mp3';
import fire from './assets/sounds/fire.mp3';
import frog from './assets/sounds/frog.mp3';
import gasp from './assets/sounds/gasp.mp3';
import glassBreak from './assets/sounds/glass-break.mp3';
import glassClink from './assets/sounds/glass-clink.mp3';
import goose from './assets/sounds/goose.mp3';
import heartbeat from './assets/sounds/heartbeat.mp3';
import hen from './assets/sounds/hen.mp3';
import horse from './assets/sounds/horse.mp3';
import kiss from './assets/sounds/kiss.mp3';
import laugh from './assets/sounds/laugh.mp3';
import page from './assets/sounds/page.mp3';
import paper from './assets/sounds/paper.mp3';
import phone from './assets/sounds/phone.mp3';
import rain from './assets/sounds/rain.mp3';
import rooster from './assets/sounds/rooster.mp3';
import sheep from './assets/sounds/sheep.mp3';
import splash from './assets/sounds/splash.mp3';
import stepsGrass from './assets/sounds/steps-grass.mp3';
import stepsWood from './assets/sounds/steps-wood.mp3';
import thunder from './assets/sounds/thunder.mp3';
import wind from './assets/sounds/wind.mp3';

/** Our sounds by id: the synthesised set from apps/video/sounds, then the recorded CC0 effects (apps/video/SOUNDS.md). */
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
  applause,
  bell,
  birds,
  bubbles,
  car,
  cat,
  cheer,
  clock,
  cloth,
  cow,
  creak,
  crow,
  crowd,
  dog,
  door,
  'door-knock': doorKnock,
  drip,
  duck,
  fire,
  frog,
  gasp,
  'glass-break': glassBreak,
  'glass-clink': glassClink,
  goose,
  heartbeat,
  hen,
  horse,
  kiss,
  laugh,
  page,
  paper,
  phone,
  rain,
  rooster,
  sheep,
  splash,
  'steps-grass': stepsGrass,
  'steps-wood': stepsWood,
  thunder,
  wind,
};
