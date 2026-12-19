import { describe, expect, it } from 'vitest';

import {
  FREESTYLE_API,
  FREESTYLE_TAGS,
  freestyleNames,
  MASCOT_MOODS,
  STUDIO_SOUNDS,
} from './studio-index';

const given = { moods: MASCOT_MOODS.filter(Boolean) };

describe('the free-style module API', () => {
  it('describes every name it gives, once, in its own entry', () => {
    const names = FREESTYLE_API.flatMap((entry) => entry.names);
    expect(new Set(names).size).toBe(names.length);
    for (const entry of FREESTYLE_API)
      for (const name of entry.names) expect(entry.text(given)).toContain(`\`${name}`);
  });

  it('gives Рупор and our fonts to our style alone', () => {
    expect(freestyleNames('slovo')).toEqual([...freestyleNames('clean'), 'Rupor', 'fonts']);
    expect(freestyleNames('clean')).not.toContain('Rupor');
  });

  it('names every mood Рупор has', () => {
    const text = FREESTYLE_API.map((entry) => entry.text(given)).join('\n');
    for (const mood of given.moods) expect(text).toContain(`'${mood}'`);
  });
});

describe('the studio sounds', () => {
  it('has each id once', () => {
    const ids = STUDIO_SOUNDS.map((sound) => sound.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('tells the model what each sound is', () => {
    for (const sound of STUDIO_SOUNDS) expect(sound.meaning.trim()).not.toBe('');
  });

  it('offers a module only sounds it has, and every one but the bed with its meaning', () => {
    const text = FREESTYLE_API.map((entry) => entry.text(given)).join('\n');
    const ids = new Set<string>(STUDIO_SOUNDS.map((sound) => sound.id));
    const sound = text.slice(text.indexOf('`Sound`'), text.indexOf('`interpolate('));
    for (const [, id] of sound.matchAll(/'([a-z0-9-]+)'/g)) expect(ids).toContain(id);
    for (const offered of STUDIO_SOUNDS)
      if (offered.kind !== 'bed') expect(sound).toContain(`'${offered.id}' — ${offered.meaning};`);
  });

  it('never offers the music bed as a cue: it already plays under the video', () => {
    const text = FREESTYLE_API.map((entry) => entry.text(given)).join('\n');
    const beds = STUDIO_SOUNDS.filter((sound) => sound.kind === 'bed').map((sound) => sound.id);
    expect(beds).toEqual(['pad']);
    expect(text).not.toContain("'pad'");
  });
});

describe('the free-style tags', () => {
  it('offers every tag the runner draws, the SVG filters among them', () => {
    const text = FREESTYLE_API.map((entry) => entry.text(given)).join('\n');
    for (const tag of [
      ...FREESTYLE_TAGS.drawing,
      ...FREESTYLE_TAGS.filters,
      ...FREESTYLE_TAGS.html,
    ])
      expect(text).toContain(`'${tag}'`);
  });
});
