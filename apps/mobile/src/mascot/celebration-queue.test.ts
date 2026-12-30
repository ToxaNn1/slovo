import type { BadgeState } from '@slovo/core';
import { describe, expect, it } from 'vitest';

import { nextCelebration, type ScreenFacts } from './celebration-queue';

const badge: BadgeState = {
  id: 'crossword-7',
  name: 'Сім поспіль',
  symbol: '7',
  family: 'collection',
  condition: { kind: 'dailyCrosswordRun', days: 7 },
  earned: true,
  date: '2026-12-08',
  isNew: true,
};
const moment = { state: 'dailyGoal', told: 1 } as const;
const reached = { level: 2, name: 'Читач', toasted: false };
const toasted = { ...reached, toasted: true };

const clear: ScreenFacts = {
  celebrations: true,
  playing: false,
  posterSeen: true,
  onStreakBreak: false,
  reached: undefined,
  earned: undefined,
  moment: undefined,
};
const inPlay = { playing: true, posterSeen: false };
const posterUp = { playing: false, posterSeen: false };

const levelToast = { kind: 'levelToast', reached };
const levelScreen = { kind: 'levelScreen', reached, turn: 'level-2' };
const badgeToast = { kind: 'badgeToast', badge };
const stampSoon = { kind: 'stampSoon', turn: badge.id };
const badgeStamp = { kind: 'badgeStamp', badge, turn: badge.id };
const crosswordStamp = { kind: 'crosswordStamp', badge, turn: badge.id };
const goal = { kind: 'moment', moment };
const nothing = { kind: 'nothing' };

const earnedAs = (kind: 'inGame' | 'toast' | 'stamp' | 'crosswordStamp') => ({
  earned: { kind, badge },
});

describe('the celebration whose turn it is', () => {
  it.each<[string, Partial<ScreenFacts>, object]>([
    ['nothing with nothing met', {}, nothing],

    ['a new Level’s screen out of a Game', { reached }, levelScreen],
    ['a new Level’s toast in play', { ...inPlay, reached }, levelToast],
    ['no toast twice of a Level in play', { ...inPlay, reached: toasted }, nothing],
    [
      'a toasted Level’s screen once play ends, with no beat of the poster',
      { ...posterUp, reached: toasted },
      { ...levelScreen, reached: toasted },
    ],

    ['the toast of a Game’s Badge in play', { ...inPlay, ...earnedAs('inGame') }, badgeToast],
    ['a wait for the poster’s beat', { ...posterUp, ...earnedAs('inGame') }, stampSoon],
    ['the stamp of a Game’s Badge after the beat', earnedAs('inGame'), badgeStamp],
    ['a toast on the Daily Crossword, in play or not', earnedAs('toast'), badgeToast],
    ['a stamp elsewhere', earnedAs('stamp'), badgeStamp],
    ['a stamp with no wait for a poster', { ...posterUp, ...earnedAs('stamp') }, badgeStamp],
    ['the stamp of Daily Crosswords in a row', earnedAs('crosswordStamp'), crosswordStamp],

    ['the Daily Goal met', { moment }, goal],
    ['no Daily Goal on Settings › Перерва', { moment, onStreakBreak: true }, nothing],
    [
      'a Badge’s stamp on Settings › Перерва all the same',
      { ...earnedAs('stamp'), onStreakBreak: true },
      badgeStamp,
    ],

    [
      'the Level before the Badge and the Goal',
      { reached, ...earnedAs('stamp'), moment },
      levelScreen,
    ],
    [
      'the Level’s toast before the Badge’s in play',
      { ...inPlay, reached, ...earnedAs('inGame'), moment },
      levelToast,
    ],
    [
      'the Badge’s toast while a toasted Level waits for the end of play',
      { ...inPlay, reached: toasted, ...earnedAs('inGame'), moment },
      badgeToast,
    ],
    ['the Badge before the Goal', { ...earnedAs('stamp'), moment }, badgeStamp],
    [
      'no Goal between the poster and the stamp',
      { ...posterUp, ...earnedAs('inGame'), moment },
      stampSoon,
    ],
    ['the Goal in play while a toasted Level waits', { ...inPlay, reached: toasted, moment }, goal],

    [
      'nothing with the counters hidden (ADR 0066)',
      { celebrations: false, reached, ...earnedAs('stamp'), moment },
      nothing,
    ],
  ])('is %s', (_, facts, shows) => {
    expect(nextCelebration({ ...clear, ...facts })).toEqual(shows);
  });
});
