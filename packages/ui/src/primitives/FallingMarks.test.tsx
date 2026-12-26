import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { Platform, Text } from 'react-native';

import { withMarks } from './FallingMarks';

const markStyle = { color: 'red' };
const letterStyle = { color: 'blue' };

afterEach(() => {
  jest.restoreAllMocks();
});

describe('the marks of a text on Android (review 26.12)', () => {
  it('styles a mark with no letter before it, as iOS does', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');

    await render(
      <Text testID="text">{withMarks('\u0301ab', '\u0301', markStyle, letterStyle)}</Text>,
    );

    const mark = screen.getByText('\u0301');
    expect(mark).toHaveStyle(markStyle);
  });
});
