import { expect, test } from 'vitest';

import { frameTimes } from './video-frames';

test('a video is cut once a second', () => {
  expect(frameTimes(3.4)).toEqual([0, 1, 2, 3]);
});

test('a long video gives at most 60 frames', () => {
  expect(frameTimes(600)).toHaveLength(60);
});

test('a video shorter than a second still gives one frame', () => {
  expect(frameTimes(0.4)).toEqual([0]);
});
