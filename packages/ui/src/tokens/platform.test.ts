import { describe, expect, it } from 'vitest';

import {
  hardShadow,
  platformDrawing,
  softShadow,
  tightLineDrop,
  typeRoles,
  typeStyle,
  type TypeRole,
} from '../tokens';

const tightRoles = [
  'cardKicker',
  'buttonLabel',
  'goalReachedButton',
  'crosswordPathLetter',
  'gamesTitle',
] as const;

describe('a tight line', () => {
  it('drops on iOS, which lays it from its foot, to where the board draws it', () => {
    for (const role of tightRoles) {
      const { size, lineHeight } = typeRoles[role];
      const expected = Math.round((((0.995 + 0.245) * size - lineHeight) / 2) * 100) / 100;
      expect(tightLineDrop(role, 'ios')).toBe(Math.max(0, expected));
    }
    expect(tightLineDrop('buttonLabel', 'ios')).toBeGreaterThan(0);
  });

  it('stays where it is on Android, which centres it as the board does', () => {
    for (const role of tightRoles) expect(tightLineDrop(role, 'android')).toBe(0);
  });
});

describe('the descent of a tight line', () => {
  const tokens = { fontFamilies: { word: 'Unbounded', ui: 'Onest' } };
  const names = Object.keys(typeRoles) as TypeRole[];
  /** The deepest tail of each family, its «у», and its line box, in em. */
  const face = {
    word: { ascent: 0.995, descent: 0.245, tail: 0.183 },
    ui: { ascent: 0.97, descent: 0.305, tail: 0.244 },
  };

  it('stays whole in every role on Android, and moves nothing', () => {
    for (const name of names) {
      const { family, size, lineHeight } = typeRoles[name];
      const { ascent, descent, tail } = face[family];
      const { paddingBottom = 0, marginBottom = 0 } = typeStyle(name, tokens, 'android');
      const underBaseline = descent * size + (lineHeight - (ascent + descent) * size) / 2;
      expect(underBaseline + paddingBottom, name).toBeGreaterThanOrEqual(tail * size);
      expect(paddingBottom + marginBottom, name).toBe(0);
    }
  });

  it('takes no room on iOS, which keeps it in the line', () => {
    for (const name of names) {
      const style = typeStyle(name, tokens, 'ios');
      expect(style).not.toHaveProperty('paddingBottom');
      expect(style).not.toHaveProperty('marginBottom');
    }
  });
});

describe('a hard shadow', () => {
  const edge = { depth: 4, color: '#3A2A20' };

  it('is the layer shadow on iOS, as it was', () => {
    expect(hardShadow(edge, 'ios')).toEqual({
      shadowColor: '#3A2A20',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 1,
      shadowRadius: 0,
    });
  });

  it('is a box shadow on Android, which draws no layer shadow', () => {
    expect(hardShadow({ ...edge, across: 2 }, 'android')).toEqual({
      boxShadow: [{ offsetX: 2, offsetY: 4, blurRadius: 0, color: '#3A2A20' }],
    });
  });
});

describe('a soft shadow', () => {
  const toast = { depth: 10, blur: 30, color: '#000000', opacity: 0.4 };

  it('takes half the board blur as its radius on iOS', () => {
    expect(softShadow(toast, 'ios')).toEqual({
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.4,
      shadowRadius: 15,
    });
  });

  it('takes the board blur and the opacity in its colour on Android', () => {
    expect(softShadow(toast, 'android')).toEqual({
      boxShadow: [{ offsetX: 0, offsetY: 10, blurRadius: 30, color: 'rgba(0, 0, 0, 0.4)' }],
    });
  });
});

describe('the tabs over the bar under them', () => {
  it('reach into the home indicator on iOS and keep clear of the gesture bar on Android', () => {
    expect(platformDrawing('ios').homeIndicatorOverlap).toBe(19);
    expect(platformDrawing('android').homeIndicatorOverlap).toBe(0);
  });
});

describe('the room under a card that fills its page', () => {
  it('goes to the card on an Android phone shorter than the iPhone SE, never on iOS', () => {
    expect(platformDrawing('ios').cardFillsBelow).toBe(0);
    expect(platformDrawing('android').cardFillsBelow).toBe(667);
  });
});
