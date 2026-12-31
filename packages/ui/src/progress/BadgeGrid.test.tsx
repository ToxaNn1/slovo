import type { BadgeFamily } from '@slovo/contracts';
import { BadgeGrid, type BadgeGridItem, EditionProvider } from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { testStrings } from '../test-strings';
import { markStateOf } from './BadgeGrid';

const levelFive: BadgeGridItem = {
  id: 'level-5',
  name: 'Level five',
  family: 'levels',
  symbol: '5',
  earned: false,
  progress: { current: 0, target: 5 },
};

const badges: readonly BadgeGridItem[] = [
  {
    id: 'streak-3',
    name: 'Three days',
    family: 'streak',
    symbol: '3',
    earned: true,
    isNew: false,
  },
  levelFive,
  {
    id: 'streak-7',
    name: 'A week',
    family: 'streak',
    symbol: '7',
    earned: false,
    progress: { current: 3, target: 7 },
  },
];

const families: readonly BadgeFamily[] = [
  { id: 'levels', name: 'Levels', description: 'Levels reached.', shape: 'wedge', tone: 'ink' },
  { id: 'games', name: 'Games', description: 'Games won.', shape: 'circle', tone: 'red' },
  { id: 'streak', name: 'Streak', description: 'Days in a row.', shape: 'hexagon', tone: 'red' },
];

const strings = testStrings({
  settings: {
    badges: {
      earnedOf: '{earned} of {total}',
    },
  },
});

async function draw(onPress: (badge: BadgeGridItem) => void, counts = true) {
  await render(
    <EditionProvider edition={{ locale: 'en' }} strings={strings}>
      <BadgeGrid
        families={families}
        badges={badges}
        counts={counts}
        statusOf={(badge) => (badge.earned ? 'Earned' : 'Not yet')}
        onPress={onPress}
      />
    </EditionProvider>,
  );
}

describe('BadgeGrid', () => {
  it('names each Badge with its status and shows the symbol of an earned one only', async () => {
    await draw(() => undefined);
    expect(screen.getByLabelText('Three days')).toHaveAccessibilityValue({ text: 'Earned' });
    expect(screen.getByLabelText('Level five')).toHaveAccessibilityValue({ text: 'Not yet' });
    expect(screen.getByTestId('badge-streak-3-mark-symbol')).toHaveTextContent('3');
    expect(screen.queryByTestId('badge-level-5-mark-symbol')).toBeNull();
    expect(screen.queryByTestId('badge-streak-7-mark-symbol')).toBeNull();
  });

  it("heads each family with a Badge, in the Edition's order, with how many of it are earned", async () => {
    await draw(() => undefined);
    const heads = screen.getAllByRole('header');
    expect(heads).toHaveLength(2);
    expect(heads[0]).toHaveTextContent('Levels');
    expect(heads[1]).toHaveTextContent('Streak');
    expect(screen.getByTestId('badge-family-streak-count')).toHaveTextContent('1 of 2');
    expect(screen.getByTestId('badge-family-levels-count')).toHaveTextContent('0 of 1');
  });

  // App pass 7a, item 51: «Без лічильників» hides the counts, not the families.
  it('heads each family without its count while the counts are hidden', async () => {
    await draw(() => undefined, false);
    expect(screen.getAllByRole('header')).toHaveLength(2);
    expect(screen.queryByTestId('badge-family-streak-count')).toBeNull();
    expect(screen.queryByText('1 of 2')).toBeNull();
  });

  it('hands the pressed Badge to onPress', async () => {
    const onPress = jest.fn<(badge: BadgeGridItem) => void>();
    await draw(onPress);
    await fireEvent.press(screen.getByLabelText('Level five'));
    expect(onPress).toHaveBeenCalledWith(levelFive);
  });

  it('writes the name and status of each Badge under its mark on the Badges screen', async () => {
    await render(
      <EditionProvider edition={{ locale: 'en' }} strings={strings}>
        <BadgeGrid
          families={families}
          badges={badges}
          size="screen"
          statusOf={(badge) => (badge.earned ? 'Earned' : 'Not yet')}
          onPress={() => undefined}
        />
      </EditionProvider>,
    );
    for (const { id, name } of badges) {
      expect(screen.getByTestId(`badge-${id}-name`)).toHaveTextContent(name);
    }
    expect(screen.getByTestId('badge-streak-3-status')).toHaveTextContent('Earned');
    expect(screen.getByTestId('badge-level-5-status')).toHaveTextContent('Not yet');
  });

  it('holds a one-letter word of a card name to the next word, so it never ends a line', async () => {
    const victory: BadgeGridItem = { ...levelFive, id: 'first-fix', name: 'Won a hard round' };
    await render(
      <EditionProvider edition={{ locale: 'en' }} strings={strings}>
        <BadgeGrid
          families={families}
          badges={[victory]}
          size="screen"
          statusOf={() => 'Not yet'}
          onPress={() => undefined}
        />
      </EditionProvider>,
    );
    // As drawn, not normalized: a normalizer reads the no-break space as a space.
    const asIs = { normalizer: (text: string) => text };
    expect(screen.getAllByText('Won a\u00a0hard round', asIs).length).toBeGreaterThan(0);
    expect(screen.queryByText('Won a hard round', asIs)).toBeNull();
  });

  it('leaves the number of a card name free to stand on a line of its own', async () => {
    await render(
      <EditionProvider edition={{ locale: 'en' }} strings={strings}>
        <BadgeGrid
          families={families}
          badges={[{ ...levelFive, id: 'learned-500', name: '500 confirmed' }]}
          size="screen"
          statusOf={() => 'Not yet'}
          onPress={() => undefined}
        />
      </EditionProvider>,
    );
    // Held together the two made one long word, and every name of the screen shrank to it.
    const words = screen.getByTestId('badge-learned-500-name-words', {
      includeHiddenElements: true,
    });
    expect(words).toHaveTextContent('500\nconfirmed', { normalizer: (text: string) => text });
  });

  it('writes no name under the marks of the Profile', async () => {
    await draw(() => undefined);
    expect(screen.getByTestId('badge-streak-3-mark-symbol')).toHaveTextContent('3');
    expect(screen.queryByTestId('badge-streak-3-name')).toBeNull();
  });

  it('keeps a Badge that waits for an easier one locked, however far its count has come', () => {
    const started = { ...levelFive, progress: { current: 2, target: 5 } } as const;
    expect(markStateOf(started)).toEqual({ kind: 'progress', fraction: 0.4 });
    expect(markStateOf({ ...started, waits: true })).toEqual({ kind: 'locked' });
  });
});
