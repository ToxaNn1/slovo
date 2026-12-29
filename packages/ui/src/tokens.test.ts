import { readFileSync } from 'node:fs';
import { URL } from 'node:url';

import { EditionTokensSchema, type FontFiles } from '@slovo/contracts';
import {
  appearanceTokens,
  capitalMarkRoom,
  paddedTypeStyle,
  stressMarkRise,
  categoryTile,
  coreTokens,
  curatedGridBox,
  designTokens,
  digitFace,
  fontScaleCap,
  roleTextSize,
  textSizeSteps,
  halftone,
  motion,
  offsetShadow,
  roleAt,
  shadowEdge,
  titleScale,
  titleSize,
  typeRoles,
  typeStyle,
  type TypeRole,
  wedges,
  withAlpha,
} from '@slovo/ui/tokens';
import { describe, expect, it } from 'vitest';

describe('withAlpha', () => {
  it('turns a #RRGGBB colour into rgba at the given opacity', () => {
    expect(withAlpha('#161616', 0.5)).toBe('rgba(22, 22, 22, 0.5)');
  });

  it('reads the hex digits in either case', () => {
    expect(withAlpha('#FfA000', 1)).toBe('rgba(255, 160, 0, 1)');
  });

  it.each(['rgba(0, 0, 0, 0.1)', '#FFF', '#GGGGGG', 'red'])('leaves %s as it is', (color) => {
    expect(withAlpha(color, 0.5)).toBe(color);
  });
});

describe('designTokens', () => {
  it('takes the Core’s neutral values for every group the Edition leaves out', () => {
    expect(designTokens({})).toEqual(coreTokens);
  });

  it('keeps the Core’s palette neutral: the accent marks a right answer and the heart, the ink a wrong one', () => {
    for (const scheme of ['light', 'dark'] as const) {
      const colors = coreTokens.colors[scheme];
      expect([colors.correct, colors.heart]).toEqual([colors.accent, colors.accent]);
      expect(colors.wrong).toBe(colors.ink);
    }
  });

  it('takes an Edition’s group over the Core’s, group by group', () => {
    const radii = { tile: 5, card: 1, chip: 2, button: 3, sheet: 4 };
    expect(designTokens({ radii })).toEqual({ ...coreTokens, radii });
  });
});

describe('appearanceTokens', () => {
  const edition = EditionTokensSchema.parse(
    JSON.parse(readFileSync(new URL('../../../editions/uk/tokens.json', import.meta.url), 'utf8')),
  );
  const malakhit = edition.colorSets?.find(({ id }) => id === 'malakhit');

  it('draws today’s look while the reader has chosen nothing', () => {
    expect(appearanceTokens(edition, {})).toEqual(designTokens(edition));
  });

  it('draws the default colour set and Word Font exactly as today’s look', () => {
    expect(appearanceTokens(edition, { colorSet: 'kinovar', wordFont: 'poster' })).toEqual(
      designTokens(edition),
    );
  });

  it('draws both looks of the chosen colour set, and keeps the fonts and the radii', () => {
    const tokens = appearanceTokens(edition, { colorSet: 'malakhit' });

    expect(tokens.colors).toEqual({ light: malakhit?.light, dark: malakhit?.dark });
    expect(tokens.fontFamilies).toEqual(designTokens(edition).fontFamilies);
    expect(tokens.radii).toEqual(designTokens(edition).radii);
  });

  it('draws the default for an id the Edition does not declare', () => {
    expect(appearanceTokens(edition, { colorSet: 'removed', wordFont: 'gone' })).toEqual(
      designTokens(edition),
    );
  });

  it('sets the whole app in the chosen Word Font, and keeps the Edition’s own families for the brand', () => {
    const tokens = appearanceTokens(edition, { wordFont: 'book' });
    const face = (name: TypeRole) => {
      const { fontFamily, fontWeight } = typeStyle(name, tokens);
      return [fontFamily, fontWeight];
    };

    expect(face('heroWord')).toEqual(['LiterataWord-ExtraBold', '800']);
    expect(face('definition')).toEqual(['LiterataText-Regular', '400']);
    expect(face('soonTag')).toEqual(['LiterataText-SemiBold', '600']);
    expect(tokens.brandFontFamilies).toEqual(designTokens(edition).fontFamilies);
  });
});

describe('a Word Font', () => {
  const text: FontFiles = {
    files: [
      { weight: '600', family: 'Semi' },
      { weight: '400', family: 'Regular' },
    ],
    trackingScale: 0.5,
  };
  const title: FontFiles = { files: [{ weight: '800', family: 'Title' }], trackingScale: 0.25 };
  const tokens = { fontFamilies: { word: title, ui: text } };

  it('draws a weight in the nearest file, the lighter of two as near, and states that file’s weight', () => {
    // The Definition asks for 500, between the two; the «soon» tag for 700.
    expect(typeRoles.definition.weight).toBe('500');
    expect(typeStyle('definition', tokens)).toMatchObject({
      fontFamily: 'Regular',
      fontWeight: '400',
    });
    expect(typeStyle('soonTag', tokens)).toMatchObject({ fontFamily: 'Semi', fontWeight: '600' });
  });

  it('keeps its own share of each role’s tracking, and the role’s size', () => {
    expect(typeStyle('heroWord', tokens)).toMatchObject({
      fontFamily: 'Title',
      fontSize: 44,
      lineHeight: 46,
      letterSpacing: -1.3 * 0.25,
    });
    expect(typeStyle('soonTag', tokens).letterSpacing).toBe(0.75);
  });

  it('gets room for its taller marks without moving the line', () => {
    // The tallest mark rises 1.4 em and the deepest letter falls 0.302: 1.702 × 44 − 46 = 28.89.
    expect(capitalMarkRoom('heroWord', tokens)).toBe(29);
    expect(typeStyle('heroWord', tokens)).toMatchObject({ paddingTop: 29, marginTop: -29 });
    expect(capitalMarkRoom('definition', tokens)).toBe(0);
  });

  it('keeps the tops of a small UI text on a line as tall as its size, in every font', () => {
    // «3 з 10 · Чи знаєш ти це слово?», 15 on 15: iOS keeps 0.305 em of descent at the line's foot.
    const above = (families: Parameters<typeof typeStyle>[1]) => {
      const {
        fontSize,
        lineHeight,
        paddingTop = 0,
        marginTop = 0,
      } = typeStyle('rarityTestCount', families);
      expect(paddingTop + marginTop).toBe(0);
      return (lineHeight + paddingTop) / fontSize - 0.305;
    };
    // The Stress mark over «і» in the notebook font; a capital «Й» in Onest.
    expect(above(tokens)).toBeGreaterThanOrEqual(1.062);
    expect(above({ fontFamilies: { word: 'Word', ui: 'Text' } })).toBeGreaterThanOrEqual(0.924);
  });

  it('leaves a text with a padding of its own without that room', () => {
    const field = paddedTypeStyle('fieldText', tokens);
    expect([field.paddingTop, field.marginTop]).toEqual([undefined, undefined]);
  });

  it('tells how far a Stress mark rises over the Lemma’s line, for the text above it', () => {
    // Over «ї» the mark reaches 1.19 em, and the line holds its size less 0.302: 1.492 × 76 − 76.
    expect(stressMarkRise('heroLemma', tokens)).toBe(38);
    expect(stressMarkRise('heroLemma', { fontFamilies: { word: 'Word', ui: 'Text' } })).toBe(25);
  });

  it('draws its own digits, where the Edition’s word family takes the UI family’s', () => {
    const brand = { fontFamilies: { word: 'Word', ui: 'Text' } };

    expect(digitFace(brand, typeStyle('heroWord', brand))).toMatchObject({ fontFamily: 'Text' });
    expect(digitFace(tokens, typeStyle('heroWord', tokens))).toBeUndefined();
  });
});

describe('the UA Edition’s design tokens', () => {
  const tokens = designTokens(
    EditionTokensSchema.parse(
      JSON.parse(
        readFileSync(new URL('../../../editions/uk/tokens.json', import.meta.url), 'utf8'),
      ),
    ),
  );

  // Every colour variable of the boards' `[data-th]` blocks (docs/design/export,
  // e.g. XFeed.dc.html), by the role that draws it: --bg, --ink, --sf, --sf2,
  // --line, --mute, --tile, --edge, --hl, --sil, --bar, and the red with its edge.
  it('yields every colour of the boards’ light Theme', () => {
    expect(tokens.colors.light).toMatchObject({
      background: '#FFF4E6',
      ink: '#140C0A',
      surface: '#FFFBF5',
      surfaceSunken: '#F5E4CF',
      line: 'rgba(20, 12, 10, 0.13)',
      muted: '#6B5D55',
      tile: '#FFFBF5',
      tileEdge: '#DCC2A6',
      highlight: '#F2D3AE',
      silhouette: 'rgba(20, 12, 10, 0.14)',
      tabBar: 'rgba(255, 244, 230, 0.94)',
      accent: '#FF3B2F',
      accentEdge: '#C4271D',
      onAccent: '#FFFFFF',
    });
  });

  it('yields every colour of the boards’ dark Theme', () => {
    expect(tokens.colors.dark).toMatchObject({
      background: '#140C0A',
      ink: '#FFF4E6',
      surface: '#221714',
      surfaceSunken: '#2E201B',
      line: 'rgba(255, 244, 230, 0.13)',
      muted: '#BDAE9F',
      tile: '#33241F',
      tileEdge: '#050302',
      highlight: '#5A3C33',
      silhouette: 'rgba(255, 244, 230, 0.1)',
      tabBar: 'rgba(20, 12, 10, 0.94)',
      accent: '#FF3B2F',
      accentEdge: '#C4271D',
      onAccent: '#FFFFFF',
    });
  });

  it('draws an answer, the heart and a destructive action in the design’s red in both Themes', () => {
    for (const scheme of ['light', 'dark'] as const) {
      const colors = tokens.colors[scheme];
      expect([colors.correct, colors.heart, colors.destructive]).toEqual(Array(3).fill('#FF3B2F'));
      expect(colors.wrong).toBe(colors.ink);
    }
  });

  it('sets the word in Unbounded and the UI in Onest', () => {
    expect(typeStyle('heroWord', tokens)).toEqual({
      fontFamily: 'Unbounded',
      fontSize: 44,
      fontWeight: '900',
      lineHeight: 46,
      letterSpacing: -1.3,
      textTransform: 'none',
      paddingTop: 13,
      marginTop: -13,
    });
    expect(typeStyle('definition', tokens)).toMatchObject({
      fontFamily: 'Onest',
      fontSize: 19,
      fontWeight: '500',
    });
  });
});

describe('the Core’s shape, type and motion roles', () => {
  it('sets the eyebrow in capitals, spaced out', () => {
    expect(typeStyle('eyebrow', coreTokens)).toMatchObject({
      textTransform: 'uppercase',
      letterSpacing: 2,
      fontWeight: '700',
    });
  });

  it('sets the screen titles and the button labels in capitals, as the board', () => {
    const transform = (name: Parameters<typeof typeStyle>[0]) =>
      typeStyle(name, coreTokens).textTransform;
    expect([transform('screenTitle'), transform('gamesTitle'), transform('buttonLabel')]).toEqual([
      'uppercase',
      'uppercase',
      'uppercase',
    ]);
  });

  it('gives a capital with a mark above it room above a tight line in every word role, without moving the line', () => {
    // Measured in Unbounded Black: Ї rises 1.010 em above the baseline, the
    // descent is 0.245 em. iOS cuts a line set tighter than the font from the
    // top, so the baseline sits 0.245 em above the line's bottom. A capital Й
    // or Ї can open any word role, capitalised or not.
    const isTypeRole = (name: string): name is TypeRole => name in typeRoles;
    const wordRoles = Object.keys(typeRoles)
      .filter(isTypeRole)
      .filter((name) => typeRoles[name].family === 'word');
    expect(wordRoles).toEqual(
      expect.arrayContaining(['buttonLabel', 'screenTitle', 'heading', 'heroWord', 'giantLetter']),
    );
    for (const name of wordRoles) {
      const { fontSize, lineHeight, paddingTop = 0, marginTop = 0 } = typeStyle(name, coreTokens);
      const capitalTop = lineHeight - 0.245 * fontSize - 1.01 * fontSize;
      expect({ name, room: paddingTop + capitalTop >= 0 }).toEqual({ name, room: true });
      expect({ name, line: paddingTop + marginTop }).toEqual({ name, line: 0 });
    }
  });

  it('gives a word role drawn at another size room for its capital marks at that size', () => {
    // The poster's watermark, 32 points on a 32-point line, drawn at thirty
    // times the size: the Stress mark over «ї» needs 1.325 × 960 = 1272 points of line, rounded up.
    expect(roleAt('posterWatermark', coreTokens, 960)).toEqual({
      fontSize: 960,
      lineHeight: 960,
      paddingTop: 313,
      marginTop: -313,
    });
    // A role whose line already holds its letters needs no room at any size.
    expect(roleAt('definition', coreTokens, 57)).toEqual({ fontSize: 57, lineHeight: 81 });
  });

  it('keeps the button label’s 15-point line on the board', () => {
    expect(typeStyle('buttonLabel', coreTokens)).toMatchObject({
      fontSize: 15,
      lineHeight: 15,
      paddingTop: 5,
      marginTop: -5,
    });
  });

  it('carries each role’s weight, so a component sets none: black for the loud roles, light for reading text', () => {
    const weight = (name: Parameters<typeof typeStyle>[0]) =>
      typeStyle(name, coreTokens).fontWeight;
    expect([weight('shout'), weight('screenTitle'), weight('buttonLabel')]).toEqual([
      '900',
      '900',
      '900',
    ]);
    expect([weight('heading'), weight('listWord')]).toEqual(['800', '800']);
    expect([weight('definition'), weight('example'), weight('explanation')]).toEqual([
      '500',
      '400',
      '400',
    ]);
  });

  it('maps the text size ladder to the design’s three steps', () => {
    expect(textSizeSteps.system.lemma).toBe(typeStyle('heroWord', coreTokens).fontSize);
    expect(textSizeSteps.larger.definition).toBeCloseTo(textSizeSteps.system.definition * 1.15, 0);
    expect(textSizeSteps.largest.lemma).toBeCloseTo(textSizeSteps.system.lemma * 1.3, 0);
  });

  it('drops a pressed tile by the depth its shadow loses, onto the red edge under red', () => {
    expect(offsetShadow.rest.depth - offsetShadow.pressed.depth).toBe(
      offsetShadow.pressed.translateY,
    );
    expect(shadowEdge(coreTokens.colors.light, true)).toBe(coreTokens.colors.light.accentEdge);
    expect(shadowEdge(coreTokens.colors.light, false)).toBe(coreTokens.colors.light.tileEdge);
  });

  it('gives every wedge points inside its box', () => {
    for (const points of Object.values(wedges)) {
      expect(points.length).toBeGreaterThanOrEqual(3);
      expect(points.flat().every((value) => value >= 0 && value <= 1)).toBe(true);
    }
  });

  it('answers a press in 80 ms and fades everything in 300 ms under Reduce Motion', () => {
    expect(motion.press.duration).toBe(80);
    expect(motion.reduceMotion.duration).toBe(300);
    expect(halftone).toEqual({ dot: 'rgba(20, 12, 10, 0.22)', radius: 1.1, cell: 6 });
  });
});

describe('a type role’s Text size rule', () => {
  it('lets reading text grow with the phone’s text size up to the text cap', () => {
    expect(roleTextSize('definition')).toEqual({ maxFontSizeMultiplier: fontScaleCap.text });
  });

  it('holds a title and a count to the number cap, and a quiz clue to the clue cap', () => {
    expect([roleTextSize('screenTitle'), roleTextSize('progressCount')]).toEqual([
      { maxFontSizeMultiplier: fontScaleCap.number },
      { maxFontSizeMultiplier: fontScaleCap.number },
    ]);
    expect(roleTextSize('crosswordClue')).toEqual({ maxFontSizeMultiplier: fontScaleCap.clue });
  });

  it('never grows a giant number above its size, and keeps a streak-freeze number in its tile', () => {
    expect(roleTextSize('profileStreak')).toEqual({ maxFontSizeMultiplier: fontScaleCap.fixed });
    expect(roleTextSize('freezeNumber')).toEqual({ maxFontSizeMultiplier: fontScaleCap.tile });
  });

  it('keeps the Best Streak tile’s number and label at their size, so the tile keeps its box', () => {
    expect([roleTextSize('profileRecordNumber'), roleTextSize('profileRecordLabel')]).toEqual([
      { maxFontSizeMultiplier: fontScaleCap.fixed },
      { maxFontSizeMultiplier: fontScaleCap.fixed },
    ]);
  });

  it("keeps a word set as a picture at its size at every phone text size (the hero word, a tip's title)", () => {
    expect([roleTextSize('heroWord'), roleTextSize('tipTitle')]).toEqual([
      { allowFontScaling: false },
      { allowFontScaling: false },
    ]);
  });

  it('gives the same size two rules only as two roles', () => {
    expect(roleTextSize('toast')).toEqual({ maxFontSizeMultiplier: fontScaleCap.number });
    expect(roleTextSize('pronunciationToast')).toEqual({
      maxFontSizeMultiplier: fontScaleCap.text,
    });
    expect(typeStyle('pronunciationToast', coreTokens)).toEqual(typeStyle('toast', coreTokens));
  });

  it('never lets a role grow past the text cap', () => {
    for (const name of Object.keys(typeRoles).filter((key): key is TypeRole => key in typeRoles)) {
      const rule = roleTextSize(name);
      if ('maxFontSizeMultiplier' in rule) {
        expect(rule.maxFontSizeMultiplier).toBeLessThanOrEqual(fontScaleCap.text);
      }
    }
  });
});

describe('titleScale', () => {
  it('sets the card titles on one fixed scale at M, largest first', () => {
    expect(titleScale).toEqual([50, 44, 40, 36, 32, 28, 26, 24, 22, 20]);
  });

  it('starts a Word or a Synonym Row at 44, a Correction at 32, a phrase and the non-standard forms at 26', () => {
    const titles: readonly TypeRole[] = [
      'heroWord',
      'synonymDominant',
      'idiomExpression',
      'tipTitle',
      'nonStandardForm',
      'correctionStruck',
      'correctionStandard',
    ];
    expect(titles.map((name) => typeRoles[name].size)).toEqual([44, 44, 26, 26, 26, 26, 32]);
  });

  it("takes a title role at the Lemma's size: its share of the Lemma's own", () => {
    // At L the Lemma is 51, so a title of 26 at M takes 26 × 51 / 44.
    const lemma = { fontSize: textSizeSteps.larger.lemma, lineHeight: 66.3 };
    const drawn = titleSize('idiomExpression', lemma);
    expect(drawn.fontSize).toBeCloseTo((26 * 51) / 44);
    expect(drawn.lineHeight).toBeCloseTo((typeRoles.idiomExpression.lineHeight * 51) / 44);
  });
});

describe('a Curated Collection’s grid tile', () => {
  it('keeps a three-line name and its count under the pictogram, off the art', () => {
    // QA 10.12: on the iPhone SE «Лайка без матюків» and its count sat on the shapes.
    const { big, small, padding, height } = curatedGridBox;
    const art = Math.max(big.top + big.side, small.top + small.side);
    const name = 3 * typeRoles.gridTileName.lineHeight;
    const count = categoryTile.countGap + typeRoles.categoryCount.lineHeight;
    expect(height - padding).toBeGreaterThanOrEqual(art + name + count);
  });
});
