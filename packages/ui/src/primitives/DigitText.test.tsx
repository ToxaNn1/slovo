import { coreTokens, DigitText, digitFaceScale, digitRuns, TokensProvider } from '@slovo/ui';
import { describe, expect, it } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { StyleSheet, type StyleProp, type TextStyle } from 'react-native';

const withFonts = { ...coreTokens, fontFamilies: { word: 'Unbounded', ui: 'Onest' } };

async function renderDigits(text: string | number, fontFamily: string) {
  await render(
    <TokensProvider tokens={withFonts} colorScheme="light">
      <DigitText testID="digits" style={{ fontFamily, fontSize: 20 }}>
        {text}
      </DigitText>
    </TokensProvider>,
  );
}

/** The family and size a piece of text is drawn in. */
function face(piece: ReturnType<typeof screen.getByText>) {
  const { style } = piece.props as { style: StyleProp<TextStyle> };
  const flat = StyleSheet.flatten(style) ?? {};
  return { family: flat.fontFamily, size: flat.fontSize };
}

describe('digitRuns', () => {
  it('cuts a text into runs of digits and runs of the rest', () => {
    expect(digitRuns('WORD OF THE DAY · 20.11')).toEqual([
      { text: 'WORD OF THE DAY · ', digits: false },
      { text: '20', digits: true },
      { text: '.', digits: false },
      { text: '11', digits: true },
    ]);
    expect(digitRuns('100')).toEqual([{ text: '100', digits: true }]);
    expect(digitRuns('')).toEqual([]);
  });
});

describe('DigitText', () => {
  it('sets the digits of word-family text in the UI family, as tall as the capitals', async () => {
    await renderDigits('+50 XP', 'Unbounded');

    expect(screen.getByTestId('digits')).toHaveTextContent('+50 XP');
    expect(face(screen.getByTestId('digits'))).toEqual({ family: 'Unbounded', size: 20 });
    expect(face(screen.getByText('50'))).toEqual({ family: 'Onest', size: 20 * digitFaceScale });
  });

  it('takes a number as its text', async () => {
    await renderDigits(10, 'Unbounded');

    expect(screen.getByTestId('digits')).toHaveTextContent('10');
    expect(face(screen.getByText('10'))).toEqual({ family: 'Onest', size: 20 * digitFaceScale });
  });

  it('leaves text in the UI family as it is', async () => {
    await renderDigits('10 words', 'Onest');

    expect(screen.queryByText('10')).not.toBeOnTheScreen();
    expect(face(screen.getByText('10 words'))).toEqual({ family: 'Onest', size: 20 });
  });
});
