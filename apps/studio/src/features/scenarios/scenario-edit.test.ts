import type { Scenario, Scene } from '@slovo/contracts/studio';
import { describe, expect, test } from 'vitest';

import { editScene, moveScene, readHashtags, sceneDuration, showHashtags } from './scenario-edit';

const scene = (text: string): Scene => ({
  text,
  sub: '',
  options: [],
  dur: 3,
});

const scenario: Scenario = {
  title: 'Тест',
  format: 'missing',
  why: '',
  check: '',
  scenes: [scene('один'), scene('два'), scene('три')],
  caption: '',
  hashtags: [],
  emoji: [],
};

const texts = (edited: Scenario) => edited.scenes.map((kept) => kept.text);

describe('scene order', () => {
  test('a scene moves up and down by one', () => {
    expect(texts(moveScene(scenario, 1, -1))).toEqual(['два', 'один', 'три']);
    expect(texts(moveScene(scenario, 1, 1))).toEqual(['один', 'три', 'два']);
  });

  test('the first scene does not move up, nor the last down', () => {
    expect(moveScene(scenario, 0, -1)).toBe(scenario);
    expect(moveScene(scenario, 2, 1)).toBe(scenario);
  });
});

test('an edit changes only its own scene', () => {
  const edited = editScene(scenario, 1, { text: 'нове', dur: 5 });
  expect(texts(edited)).toEqual(['один', 'нове', 'три']);
  expect(edited.scenes[1]?.dur).toBe(5);
  expect(scenario.scenes[1]?.text).toBe('два');
});

test('a scene lasts 1 to 9 seconds in steps of half a second', () => {
  expect(sceneDuration('0')).toBe(1);
  expect(sceneDuration('12')).toBe(9);
  expect(sceneDuration('2.3')).toBe(2.5);
  expect(sceneDuration('')).toBe(1);
});

test('hashtags read with or without # and show with it', () => {
  const tags = readHashtags('рідкісніслова, #рупор  #рупор a мова');
  expect(tags).toEqual(['#рідкісніслова', '#рупор', '#мова']);
  expect(showHashtags(tags)).toBe('#рідкісніслова #рупор #мова');
});
