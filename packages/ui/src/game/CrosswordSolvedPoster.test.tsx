import { CrosswordSolvedPoster, EditionProvider } from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { testStrings } from '../test-strings';

const strings = testStrings({
  game: {
    dailyCrossword: {
      solvedScreen: {
        title: 'Solved!',
        titleHinted: 'Solved with hints',
        shareNoSpoiler: 'Share without a spoiler',
        share: 'Share',
        toGames: 'To games',
      },
    },
  },
});

describe('CrosswordSolvedPoster', () => {
  it('reads its share heading in the Edition’s language', async () => {
    await render(
      <EditionProvider edition={{ locale: 'uk' }} strings={strings}>
        <CrosswordSolvedPoster
          time="3:42"
          hinted={false}
          grid={[[true, false]]}
          share={{ title: 'SLOVO · Crossword 12', line: '3:42' }}
          onShare={jest.fn()}
          onToGames={jest.fn()}
        />
      </EditionProvider>,
    );

    expect(screen.getByRole('header', { name: 'Share without a spoiler' })).toHaveProp(
      'accessibilityLanguage',
      'uk',
    );
  });

  // QA 10.12: a Daily Crossword solved with Hints said a plain «Розгадано!».
  it.each([
    [false, 'Solved!'],
    [true, 'Solved with hints'],
  ])('heads a solve with Hints %s as «%s»', async (hinted, title) => {
    await render(
      <EditionProvider edition={{ locale: 'uk' }} strings={strings}>
        <CrosswordSolvedPoster
          time="3:42"
          hinted={hinted}
          grid={[[true, false]]}
          share={{ title: 'SLOVO · Crossword 12', line: '3:42' }}
          onShare={jest.fn()}
          onToGames={jest.fn()}
        />
      </EditionProvider>,
    );

    expect(screen.getByText(title)).toBeOnTheScreen();
  });

  it('keeps each button label to one line, shrunk to fit, rather than breaking a word', async () => {
    await render(
      <EditionProvider edition={{ locale: 'uk' }} strings={strings}>
        <CrosswordSolvedPoster
          time="3:42"
          hinted={false}
          grid={[[true, false]]}
          share={{ title: 'SLOVO · Crossword 12', line: '3:42' }}
          onShare={jest.fn()}
          onToGames={jest.fn()}
        />
      </EditionProvider>,
    );

    for (const label of ['Share', 'To games']) {
      expect(screen.getByText(label)).toHaveProp('numberOfLines', 1);
      expect(screen.getByText(label)).toHaveProp('adjustsFontSizeToFit', true);
    }
  });

  /** The red panel as drawn. */
  const panel = () => screen.getByTestId('crossword-solved-panel-foot').parent;

  const fiveRows = Array.from({ length: 5 }, () => [true, false, true, true, true]);

  const renderPoster = () =>
    render(
      <EditionProvider edition={{ locale: 'uk' }} strings={strings}>
        <CrosswordSolvedPoster
          time="3:42"
          hinted={false}
          grid={fiveRows}
          share={{ title: 'SLOVO · Crossword 12', line: '3:42' }}
          onShare={jest.fn()}
          onToGames={jest.fn()}
        />
      </EditionProvider>,
    );

  it('lowers the red panel so the whole grid fits the first screen of a short phone', async () => {
    await renderPoster();

    await fireEvent(screen.getByTestId('crossword-solved-screen'), 'layout', {
      nativeEvent: { layout: { width: 375, height: 540 } },
    });
    await fireEvent(screen.getByTestId('crossword-solved-body'), 'layout', {
      nativeEvent: { layout: { width: 375, height: 300 } },
    });

    expect(panel()).toHaveStyle({ minHeight: 540 - 300 - 20 });
  });

  it('keeps the red panel at its full height where the screen has room', async () => {
    await renderPoster();

    await fireEvent(screen.getByTestId('crossword-solved-screen'), 'layout', {
      nativeEvent: { layout: { width: 430, height: 800 } },
    });
    await fireEvent(screen.getByTestId('crossword-solved-body'), 'layout', {
      nativeEvent: { layout: { width: 430, height: 300 } },
    });

    expect(panel()).toHaveStyle({ minHeight: 400 });
  });
});
