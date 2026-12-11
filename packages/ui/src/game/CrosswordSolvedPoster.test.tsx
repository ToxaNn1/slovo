import { CrosswordSolvedPoster, EditionProvider } from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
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
});
