import { describe, expect, it } from 'vitest';

import { FREESTYLE_API, freestyleNames, MASCOT_MOODS, STUDIO_SOUNDS } from './studio';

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

  it('tells the model what each recorded sound is', () => {
    for (const sound of STUDIO_SOUNDS)
      if (sound.kind === 'recorded') expect(sound.meaning.trim()).not.toBe('');
  });

  it('offers a module only sounds it has, and every recorded one with its meaning', () => {
    const text = FREESTYLE_API.map((entry) => entry.text(given)).join('\n');
    const ids = new Set<string>(STUDIO_SOUNDS.map((sound) => sound.id));
    const sound = text.slice(text.indexOf('`Sound`'), text.indexOf('`interpolate('));
    for (const [, id] of sound.matchAll(/'([a-z0-9-]+)'/g)) expect(ids).toContain(id);
    for (const recorded of STUDIO_SOUNDS)
      if (recorded.kind === 'recorded')
        expect(sound).toContain(`'${recorded.id}' — ${recorded.meaning};`);
  });
});
