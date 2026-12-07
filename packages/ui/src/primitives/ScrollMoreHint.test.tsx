import { describe, expect, it } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { ScrollView } from 'react-native';

import { ScrollMoreHint, useScrollMore } from './ScrollMoreHint';

/** A box that scrolls inside itself, with `blank` points of padding at its content's foot. */
function Box({ blank }: { blank?: number | undefined }) {
  const { more, onScrolledTo: _, ...scroll } = useScrollMore(blank);
  return (
    <>
      <ScrollView testID="box" {...scroll} />
      <ScrollMoreHint testID="more" more={more} color="#fff" ink="#000" />
    </>
  );
}

/** The box laid out `height` points tall over content `content` points tall, scrolled to `offset`. */
async function lay(
  height: number,
  content: number,
  { blank, offset = 0 }: { blank?: number | undefined; offset?: number } = {},
) {
  await render(<Box blank={blank} />);
  const box = screen.getByTestId('box');
  await fireEvent(box, 'layout', { nativeEvent: { layout: { height } } });
  await fireEvent(box, 'contentSizeChange', 300, content);
  await fireEvent(box, 'scroll', { nativeEvent: { contentOffset: { y: offset } } });
}

/** The sign is hidden from VoiceOver, so it is looked up among hidden elements too. */
const sign = () => screen.queryByTestId('more', { includeHiddenElements: true });

describe('the scroll-more sign', () => {
  it('shows while content runs below the box', async () => {
    await lay(400, 480);
    expect(sign()).toBeTruthy();
  });

  it('stays away while the content fits', async () => {
    await lay(400, 400);
    expect(sign()).toBeNull();
  });

  it('goes once the box is scrolled to its bottom', async () => {
    await lay(400, 480, { offset: 80 });
    expect(sign()).toBeNull();
  });

  // App pass 06.12: the Weekly Recap card ran 5 pt past its frame on iPhone 17, all of it the
  // card's bottom padding, and showed the arrow under options that were all in sight.
  it('stays away while only the blank at the content’s foot lies below', async () => {
    await lay(400, 405, { blank: 20 });
    expect(sign()).toBeNull();
  });

  it('shows once content past that blank lies below', async () => {
    await lay(400, 430, { blank: 20 });
    expect(sign()).toBeTruthy();
  });
});
