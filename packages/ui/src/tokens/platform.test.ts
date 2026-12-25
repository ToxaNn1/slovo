import { describe, expect, it } from 'vitest';

import {
  drawnFontSize,
  hardShadow,
  platformDrawing,
  softShadow,
  tightLineDrop,
  typeRoles,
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

describe('a font size', () => {
  it('is given as it is on iOS', () => {
    expect(drawnFontSize(27.37, 2, 'ios')).toBe(27.37);
  });

  it('is given down to a whole pixel on Android, so its rounding up never draws it wider', () => {
    expect(drawnFontSize(27.37, 2, 'android')).toBe(27);
    expect(drawnFontSize(27.37, 3, 'android')).toBeCloseTo(82 / 3);
    expect(drawnFontSize(28, 2.625, 'android')).toBeCloseTo(73 / 2.625);
    expect(drawnFontSize(24, 2, 'android')).toBe(24);
  });
});

describe('the tabs over the bar under them', () => {
  it('reach into the home indicator on iOS and keep clear of the gesture bar on Android', () => {
    expect(platformDrawing('ios').homeIndicatorOverlap).toBe(19);
    expect(platformDrawing('android').homeIndicatorOverlap).toBe(0);
  });

  it('take the status bar from each screen on iOS and from the app on Android', () => {
    expect(platformDrawing('ios').statusBarByScreen).toBe(true);
    expect(platformDrawing('android').statusBarByScreen).toBe(false);
  });
});
