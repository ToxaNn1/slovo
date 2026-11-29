import type { Scenario, Scene } from '@slovo/contracts/studio';

/** The owner's edit of one scene: the fields it changes. */
export function editScene(scenario: Scenario, index: number, change: Partial<Scene>): Scenario {
  return {
    ...scenario,
    scenes: scenario.scenes.map((scene, at) => (at === index ? { ...scene, ...change } : scene)),
  };
}

/** Moves a scene one place up (-1) or down (1); at the edge the Scenario stays as it is. */
export function moveScene(scenario: Scenario, index: number, by: -1 | 1): Scenario {
  const to = index + by;
  const moving = scenario.scenes[index];
  const other = scenario.scenes[to];
  if (moving === undefined || other === undefined) return scenario;
  const scenes = [...scenario.scenes];
  scenes[to] = moving;
  scenes[index] = other;
  return { ...scenario, scenes };
}

/** A scene's seconds as typed: 1 to 9, in steps of half a second. */
export function sceneDuration(typed: string): number {
  const seconds = Number(typed.replace(',', '.'));
  if (!Number.isFinite(seconds)) return 1;
  return Math.min(9, Math.max(1, Math.round(seconds * 2) / 2));
}

const SOUND_ID = /^[a-z0-9-]{1,40}$/;

/** A scene's sounds as typed: up to 4 ids of our sounds, the rest dropped. */
export function readSounds(typed: string): string[] {
  return typed
    .toLowerCase()
    .split(/[\s,;]+/)
    .filter((id) => SOUND_ID.test(id))
    .slice(0, 4);
}

/** Hashtags as typed: each with its #, 2 to 41 characters, no repeats, up to 12. */
export function readHashtags(typed: string): string[] {
  const tags = typed
    .split(/[\s,;]+/)
    .map((word) => word.replace(/^#+/, ''))
    .filter((word) => word.length >= 2 && word.length <= 40)
    .map((word) => `#${word}`);
  return [...new Set(tags)].slice(0, 12);
}

export const showHashtags = (tags: readonly string[]) => tags.join(' ');
