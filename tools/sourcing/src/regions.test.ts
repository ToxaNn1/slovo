import { describe, expect, it } from 'vitest';

import { esumSigla, regionOfSigla } from './regions';

describe('esumSigla', () => {
  it('reads the sigla closing each sense of an ЕСУМ gloss', () => {
    expect(
      esumSigla('довгий батіг пастухів Г, СУМ, Ж; лозина, ломака, батіг; степова трава Ва'),
    ).toEqual(['Г', 'СУМ', 'Ж', 'Ва']);
    expect(esumSigla('землянка, курна хата; циганський намет Ж')).toEqual(['Ж']);
  });

  it('reads none from a gloss without sigla, or from a Latin plant name', () => {
    expect(esumSigla('віяло')).toEqual([]);
    expect(esumSigla('кропива, Urtica urens L., Urtica dioica L.')).toEqual([]);
  });
});

describe('regionOfSigla', () => {
  it('gives the Region of a Грінченко siglum, past its volume and page', () => {
    expect(regionOfSigla({ hrinchenko: ['Шух. I. 76.'], esum: [] })).toEqual({
      kind: 'found',
      region: 'Гуцульщина',
      places: [{ siglum: 'Шух. I. 76.', source: 'Грінченко', place: 'Гуцульщина' }],
    });
    expect(regionOfSigla({ hrinchenko: ['Гол. П. 18.'], esum: [] })).toMatchObject({
      kind: 'found',
      region: 'Західна Україна',
    });
    expect(regionOfSigla({ hrinchenko: ['Галиц.'], esum: [] })).toMatchObject({
      kind: 'found',
      region: 'Галичина',
    });
    expect(regionOfSigla({ hrinchenko: ['Пирят. у.'], esum: [] })).toMatchObject({
      kind: 'found',
      region: 'Полтавщина',
    });
  });

  it("reads Верхратський's siglum the index split in two as one", () => {
    expect(regionOfSigla({ hrinchenko: ['Вх.', 'Уг. 234.', 'Ном.'], esum: [] })).toEqual({
      kind: 'found',
      region: 'Закарпаття',
      places: [{ siglum: 'Вх. Уг. 234.', source: 'Грінченко', place: 'Закарпаття' }],
    });
  });

  it('gives the Region of an ЕСУМ siglum', () => {
    expect(regionOfSigla({ hrinchenko: [], esum: ['Г', 'СУМ', 'Ж'] })).toEqual({
      kind: 'found',
      region: 'Західна Україна',
      places: [{ siglum: 'Ж', source: 'ЕСУМ', place: 'Західна Україна' }],
    });
  });

  it('names Західна Україна for several western places', () => {
    expect(regionOfSigla({ hrinchenko: ['Шух. I. 76.'], esum: ['Дз'] })).toMatchObject({
      kind: 'found',
      region: 'Західна Україна',
    });
  });

  it('keeps one live Region beside a place with no live Region', () => {
    expect(regionOfSigla({ hrinchenko: ['Пирят. у.', 'Черниг. у.'], esum: [] })).toMatchObject({
      kind: 'found',
      region: 'Полтавщина',
    });
  });

  it('leaves places far apart unclear, naming them', () => {
    expect(regionOfSigla({ hrinchenko: ['Шух. I. 76.'], esum: ['Ва'] })).toEqual({
      kind: 'unclear',
      places: [
        { siglum: 'Шух. I. 76.', source: 'Грінченко', place: 'Гуцульщина' },
        { siglum: 'Ва', source: 'ЕСУМ', place: 'Полтавщина' },
      ],
    });
  });

  it('finds nothing in sigla of books or of places with no live Region', () => {
    expect(regionOfSigla({ hrinchenko: ['Ном.', 'Кв.'], esum: ['Г', 'Нед'] })).toEqual({
      kind: 'none',
      places: [],
    });
    expect(regionOfSigla({ hrinchenko: ['Черниг. у.'], esum: ['Лис'] })).toEqual({
      kind: 'none',
      places: [
        { siglum: 'Черниг. у.', source: 'Грінченко', place: 'Чернігівщина' },
        { siglum: 'Лис', source: 'ЕСУМ', place: 'Полісся' },
      ],
    });
  });
});
