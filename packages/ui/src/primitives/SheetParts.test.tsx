import { describe, expect, it } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { EditionProvider } from '@slovo/ui';
import { SheetTitle } from './SheetParts';
import { layOutRoom, measureLines } from './text-fit.testing';
import { widthScale } from './TextFit';
import { testStrings } from '../test-strings';

function renderTitle(title: string, oneLine = false) {
  return render(
    <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
      <SheetTitle oneLine={oneLine} testID="title">
        {title}
      </SheetTitle>
    </EditionProvider>,
  );
}

/** Lays the sheet's line out `room` wide (the band's padding and outset, 30, on top) and reports its widest word as `widest` wide. */
async function fitTitle(room: number, widest: number) {
  const line = screen.getByTestId('title').parent;
  if (line === null) throw new Error('The title has no line around it');
  await layOutRoom(line, room + 30);
  await measureLines(screen.getByTestId('title-words', { includeHiddenElements: true }), [widest]);
}

describe("a bottom sheet's title", () => {
  it('keeps room above it for the end its turn lifts, so a scrolling sheet cuts none of it off', async () => {
    await renderTitle('Report a mistake');
    const band = screen.getByRole('header');

    await fireEvent(band, 'layout', { nativeEvent: { layout: { width: 300, height: 60 } } });

    // Turned by 4.4° about its left end, a band 300 wide lifts its right end 300 × tan 4.4°.
    expect(band).toHaveStyle({ marginTop: 300 * Math.tan((4.4 * Math.PI) / 180) });
  });

  it('shrinks a word wider than the band rather than break it inside (07.12 pass)', async () => {
    await renderTitle('Delete «Misanthropically»?');

    await fitTitle(250, 500);

    // The widest word, 500 wide at 19 points, is drawn just small enough for the 250 of the line.
    expect(screen.getByTestId('title')).toHaveStyle({ fontSize: 19 * widthScale(250, 500) });
  });

  it('shrinks a one-line title until the whole phrase fits its line (#2868: Android cut its second line)', async () => {
    await renderTitle('Report a mistake', true);

    // A one-line title is measured as one line, so its whole width sets the scale.
    expect(
      screen.getByTestId('title-words', { includeHiddenElements: true }).props['children'],
    ).toBe('Report a mistake');
    await fitTitle(250, 400);

    const title = screen.getByTestId('title');
    expect(title.props['numberOfLines']).toBe(1);
    expect(title).toHaveStyle({ fontSize: 19 * widthScale(250, 400) });
  });

  it('shrinks a one-line title to half its size at most, then ends it in «…»', async () => {
    await renderTitle('Report a mistake', true);

    await fitTitle(250, 1000);

    const title = screen.getByTestId('title');
    expect(title).toHaveStyle({ fontSize: 19 * 0.5 });
    expect(title.props['ellipsizeMode']).toBe('tail');
  });
});
