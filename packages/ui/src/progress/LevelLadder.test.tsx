import { coreTokens, EditionProvider, LevelLadder, TokensProvider } from '@slovo/ui';
import { describe, expect, it } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { StyleSheet, type StyleProp, type TextStyle } from 'react-native';
import { testStrings } from '../test-strings';
import { layOutRoom, measureLines } from '../primitives/text-fit.testing';
import { tightLineDrop, typeRoles } from '../tokens';

const names = ['Reader', 'Bookworm', 'Linguist'];

async function renderLadder() {
  await render(
    <TokensProvider tokens={coreTokens} colorScheme="light">
      <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
        <LevelLadder
          testID="ladder"
          tags={{ passed: 'passed', current: 'now', ahead: 'ahead' }}
          rungs={names.map((name, index) => ({
            name,
            caption: `Levels ${String(index)}`,
            first: index,
            state: index === 0 ? 'current' : 'ahead',
          }))}
        />
      </EditionProvider>
    </TokensProvider>,
  );
}

describe('LevelLadder', () => {
  it('draws every Level name at one size, the one the longest of them fits its card at', async () => {
    await renderLadder();

    const sizes: unknown[] = [];
    for (const index of names.keys()) {
      const id = `ladder-${String(index)}-name`;
      const name = screen.getByTestId(id);
      if (name.parent === null) throw new Error('The name has no line around it');
      await layOutRoom(name.parent, 100);
      await measureLines(
        screen.getByTestId(`${id}-words`, { includeHiddenElements: true }),
        [60, 80, 120],
      );
      const style = StyleSheet.flatten(
        screen.getByTestId(id).props['style'] as StyleProp<TextStyle>,
      );
      sizes.push(style?.fontSize);
    }

    expect(new Set(sizes).size).toBe(1);
    expect(sizes[0]).toBeLessThan(typeRoles.ladderName.size);
  });

  it('brings a first Level down to the middle of its wedge, where iOS draws a tight line high', async () => {
    await renderLadder();

    const drop = tightLineDrop('ladderNumber');
    expect(drop).toBeGreaterThan(3);
    for (const index of names.keys()) {
      const number = StyleSheet.flatten(
        screen.getByTestId(`ladder-${String(index)}-first`).props['style'] as StyleProp<TextStyle>,
      );
      expect(number?.transform).toEqual([{ translateY: drop }]);
    }
  });
});
