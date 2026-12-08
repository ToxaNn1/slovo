import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { ScrollView } from 'react-native';
import {
  mockRouted,
  open,
  renderScreen,
  answerSurvivalRound,
  resetGameScreen,
  startMode,
} from './test-support';

beforeEach(resetGameScreen);

/** Plays «Виживання» to its third mistake, two of its five Rounds right, from its card unless the Game is in play. */
async function loseSurvival({ fromCard = true } = {}) {
  if (fromCard) await startMode('survival');
  for (const right of [false, true, true, false, false]) {
    await waitFor(() => {
      expect(screen.getByTestId('game-lives')).toBeOnTheScreen();
    });
    await answerSurvivalRound(right);
    await fireEvent.press(screen.getByTestId('game-next'));
  }
  await waitFor(() => {
    expect(screen.getByTestId('game-end-lives-over')).toBeOnTheScreen();
  });
}

describe('the Game screen', () => {
  describe('the end posters', () => {
    it('ends a whole «Наголос» on «ФІНІШ», «ВЛУЧНО!», with its XP, the new record stamp over the record before and the glad Mascot, and «До ігор» opens the Games hub', async () => {
      await open({ best: { stress: 10 } });
      await renderScreen();

      await startMode('stress');
      for (let round = 1; round <= 15; round += 1) {
        await waitFor(() => {
          expect(screen.getByTestId('game-vowels')).toBeOnTheScreen();
        });
        await fireEvent.press(screen.getByRole('button', { name: 'о, третя літера' }));
        await fireEvent.press(screen.getByTestId('game-next'));
      }

      await waitFor(() => {
        expect(screen.getByTestId('game-end-finished')).toBeOnTheScreen();
      });
      expect(screen.getByText('ФІНІШ')).toBeOnTheScreen();
      expect(screen.getByText('ВЛУЧНО!')).toBeOnTheScreen();
      // The right answers count up from 0 (app pass 07.12).
      await waitFor(() => {
        expect(screen.getByText('15 з 15 влучань')).toBeOnTheScreen();
      });
      expect(screen.getByTestId('game-end-new-best')).toHaveTextContent('НОВИЙ РЕКОРД!');
      expect(screen.getByTestId('game-end-xp')).toHaveTextContent(/^Досвід\+\d+ XP$/);
      expect(screen.getByTestId('mascot-happy')).toBeTruthy();
      expect(screen.queryByTestId('game-end-time-up')).toBeNull();
      expect(screen.getByTestId('game-end-best')).toHaveTextContent('Рекорд15');
      expect(screen.queryByTestId('game-to-feed')).toBeNull();
      expect(screen.getByRole('header', { name: 'Огляд раундів' })).toBeOnTheScreen();

      await fireEvent.press(screen.getByTestId('game-to-games'));

      expect(screen.getByTestId('game-modes')).toBeOnTheScreen();
      expect(mockRouted).toEqual([]);
    });

    it('sets no «НОВИЙ РЕКОРД!» stamp on the first Game of a mode, though it keeps its result as the record (owner, 08.12)', async () => {
      await open({ corrections: 15 });
      await renderScreen();
      await loseSurvival();

      expect(screen.getByText('НЕ ЗДАВАЙСЯ!')).toBeOnTheScreen();
      expect(screen.queryByTestId('game-end-new-best')).toBeNull();
      expect(screen.getByTestId('game-end-best')).toHaveTextContent('Рекорд2');
    });

    it('ends «Виживання» on its third mistake on «ФІНІШ» and «НЕ ЗДАВАЙСЯ!» with the tiles (board «slogo game last»)', async () => {
      await open({ corrections: 15 });
      await renderScreen();

      await loseSurvival();

      expect(screen.getByText('ФІНІШ')).toBeOnTheScreen();
      expect(screen.getByText('НЕ ЗДАВАЙСЯ!')).toBeOnTheScreen();
      expect(screen.getByTestId('game-end-xp')).toBeOnTheScreen();
      expect(screen.queryByText('Розминка!')).toBeNull();
      expect(screen.getByTestId('game-again')).toHaveTextContent('Ще раз!');
      expect(screen.getByTestId('game-to-games')).toHaveTextContent('До ігор');
      expect(screen.queryByTestId('game-to-feed')).toBeNull();
    });

    it('offers «Ще раз!» and «До ігор» one under the other and no «До стрічки» (owner, 15.11)', async () => {
      await open({ corrections: 15 });
      await renderScreen();
      await loseSurvival();
      expect(screen.getByTestId('game-again')).toHaveTextContent('Ще раз!');
      expect(screen.getByTestId('game-to-games')).toHaveTextContent('До ігор');
      expect(screen.queryByTestId('game-to-feed')).toBeNull();
      expect(screen.queryByText('До стрічки')).toBeNull();

      await fireEvent.press(screen.getByTestId('game-again'));
      await waitFor(() => {
        expect(screen.getByRole('header', { name: 'Виживання' })).toBeOnTheScreen();
      });
      expect(screen.queryByTestId('game-end-lives-over')).toBeNull();

      await loseSurvival({ fromCard: false });
      await fireEvent.press(screen.getByTestId('game-to-games'));

      expect(screen.getByTestId('game-modes')).toBeOnTheScreen();
    });

    it('lists «Огляд раундів», a plain row for each Round whose tap does nothing', async () => {
      await open({ corrections: 15 });
      await renderScreen();
      await loseSurvival();

      expect(screen.getByRole('header', { name: 'Огляд раундів' })).toBeOnTheScreen();
      const rows = screen.getAllByTestId(/^game-review-row-/);
      expect(rows.map((row) => String(row.props['accessibilityLabel']).split(', ').at(-1))).toEqual(
        ['помилка', 'правильно', 'правильно', 'помилка', 'помилка'],
      );
      const [first] = rows;
      if (first === undefined) throw new Error('No row');
      const before = screen.toJSON();

      await fireEvent.press(first);

      expect(screen.toJSON()).toEqual(before);
      expect(mockRouted).toEqual([]);
    });

    it('ends the first screen of a short phone on a whole «Огляд раундів» with no arrow over the buttons, the Review wholly below it, and a tap scrolls down to it (owner pass 08.12)', async () => {
      await open({ corrections: 15 });
      await renderScreen();
      await loseSurvival();
      const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo');

      // iPhone SE: 469 points of scroll over the buttons, the tiles 79 high, «Огляд раундів» 15.
      const scroll = screen.getByTestId('game-end-scroll');
      await fireEvent(scroll, 'layout', { nativeEvent: { layout: { width: 375, height: 469 } } });
      await fireEvent(scroll, 'contentSizeChange', 375, 820);
      await fireEvent(screen.getByRole('header', { name: 'Огляд раундів' }), 'layout', {
        nativeEvent: { layout: { width: 335, height: 15 } },
      });
      await fireEvent(screen.getByTestId('game-end-review'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 487, width: 375, height: 300 } },
      });

      const link = screen.getByRole('button', { name: 'Огляд раундів' });
      expect(link).toHaveTextContent('Огляд раундів', { exact: true });
      expect(link.children).toHaveLength(1);
      expect(screen.getByTestId('game-end-first-screen')).toHaveStyle({ minHeight: 469 });
      expect(screen.queryByTestId('game-end-more')).toBeNull();

      await fireEvent.press(link);

      expect(scrollTo).toHaveBeenLastCalledWith({ y: 351, animated: true });
      scrollTo.mockRestore();
    });

    it('hides the line «Огляд раундів» while the Review heading is on screen, and brings it back once the heading leaves it (owner, 08.12)', async () => {
      await open({ corrections: 15 });
      await renderScreen();
      await loseSurvival();

      // iPhone SE, as above: the Review starts at 487, under 469 points of scroll.
      const scroll = screen.getByTestId('game-end-scroll');
      await fireEvent(scroll, 'layout', { nativeEvent: { layout: { width: 375, height: 469 } } });
      await fireEvent(scroll, 'contentSizeChange', 375, 820);
      await fireEvent(screen.getByRole('header', { name: 'Огляд раундів' }), 'layout', {
        nativeEvent: { layout: { width: 335, height: 15 } },
      });
      await fireEvent(screen.getByTestId('game-end-review'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 487, width: 375, height: 300 } },
      });
      const scrollBy = (y: number) =>
        fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { x: 0, y } } });
      expect(screen.getByRole('button', { name: 'Огляд раундів' })).toBeOnTheScreen();

      await scrollBy(351);
      expect(screen.queryByRole('button', { name: 'Огляд раундів' })).toBeNull();
      expect(
        screen.getByTestId('game-end-to-review-line', { includeHiddenElements: true }),
      ).toHaveProp('pointerEvents', 'none');

      // The heading still on screen: the line stays away.
      await scrollBy(40);
      expect(screen.queryByRole('button', { name: 'Огляд раундів' })).toBeNull();

      // The heading under the fold again.
      await scrollBy(0);
      expect(screen.getByRole('button', { name: 'Огляд раундів' })).toBeOnTheScreen();
      expect(screen.getByTestId('game-end-to-review-line')).toHaveProp('pointerEvents', 'auto');
    });

    it('shows «Огляд раундів» right under the tiles on a tall phone, with no line to it and no arrow over the buttons while more rows lie below (owner, 08.12)', async () => {
      await open({ corrections: 15 });
      await renderScreen();
      await loseSurvival();

      // iPhone 17 Pro Max: 758 points of scroll over the buttons.
      const scroll = screen.getByTestId('game-end-scroll');
      await fireEvent(scroll, 'layout', { nativeEvent: { layout: { width: 440, height: 758 } } });
      await fireEvent(scroll, 'contentSizeChange', 440, 1000);
      await fireEvent(screen.getByRole('header', { name: 'Огляд раундів' }), 'layout', {
        nativeEvent: { layout: { width: 400, height: 15 } },
      });

      expect(screen.queryByTestId('game-end-to-review')).toBeNull();
      expect(screen.queryByTestId('game-end-more')).toBeNull();
      expect(screen.getByRole('header', { name: 'Огляд раундів' })).toBeOnTheScreen();
    });
  });
});
