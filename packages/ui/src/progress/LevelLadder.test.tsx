import { coreTokens, EditionProvider, LevelLadder, TokensProvider } from '@slovo/ui';
import { describe, expect, it } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { StyleSheet, type StyleProp, type TextStyle } from 'react-native';
import { testStrings } from '../test-strings';
import { layOutRoom, measureLines } from '../primitives/text-fit.testing';
import { typeRoles } from '../tokens';

const names = ['Reader', 'Bookworm', 'Linguist'];

describe('LevelLadder', () => {
  it('draws every Level name at one size, the one the longest of them fits its card at', async () => {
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
});
